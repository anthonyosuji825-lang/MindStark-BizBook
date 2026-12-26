import type { Table } from 'dexie';
import { db } from './db';
import { supabase } from '../lib/supabase';
import type { OutboxEntry, SyncTable } from './types';

// ---------------------------------------------------------------------------
// BizBook sync engine
//
//  PUSH  Every local write also added a row to the outbox (see saveRow in db.ts).
//        We upload those in order, in small batches, then delete them.
//        Money tables use "insert, ignore if it already exists", so a retry after a
//        dropped connection can never duplicate or edit a sale.
//        Other tables use upsert: last write wins, by arrival time on the server.
//  PULL  For each table we ask for everything whose server timestamp (synced_at) is
//        newer than our saved cursor. A local row that still has an unsent change is
//        never overwritten by the server copy.
//  Never blocks the user: all failures just leave the outbox in place and retry later.
// ---------------------------------------------------------------------------

type Row = { id: string; synced_at?: string } & Record<string, unknown>;

/** Parents before children, so foreign keys always find their parent. */
const SYNC_ORDER: SyncTable[] = [
  'businesses', 'members', 'customers', 'staff', 'items', 'item_units',
  'sales', 'sale_lines', 'payments', 'jobs', 'purchases', 'stock_movements',
  'expenses', 'owner_drawings', 'debt_write_offs', 'reminders_log', 'notes', 'note_events', 'schedule_items', 'occurrences', 'attendance', 'policies', 'policy_changes', 'shift_types', 'roster_weeks', 'roster_entries', 'cash_counts', 'stock_counts', 'supplier_debts', 'supplier_payments',
];

/** Append-only money tables: insert once, never update. */
const LEDGER = new Set<SyncTable>([
  'sales', 'sale_lines', 'payments', 'purchases', 'stock_movements',
  'expenses', 'owner_drawings', 'debt_write_offs', 'notes', 'note_events', 'cash_counts', 'supplier_debts', 'supplier_payments',
]);

const PUSH_BATCH = 100;
const PULL_PAGE = 500;
const STUCK_AFTER = 8;          // attempts before an entry is parked and shown as "needs attention"
const EPOCH = '1970-01-01T00:00:00Z';

// ---------------------------------------------------------------------------
// Status, so the UI can show "saved on this phone, will sync"
// ---------------------------------------------------------------------------

export type SyncPhase = 'idle' | 'syncing' | 'offline' | 'error' | 'signed_out';

export interface SyncStatus {
  phase: SyncPhase;
  pending: number;              // changes saved on this phone but not yet uploaded
  stuck: number;                // changes the server keeps rejecting (needs a look)
  lastSyncAt: string | null;
  lastError: string | null;
}

let status: SyncStatus = {
  phase: 'idle', pending: 0, stuck: 0, lastSyncAt: null, lastError: null,
};
const listeners = new Set<(s: SyncStatus) => void>();

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((fn) => fn(status));
}

export function subscribeSyncStatus(fn: (s: SyncStatus) => void): () => void {
  listeners.add(fn);
  fn(status);
  return () => {
    listeners.delete(fn);
  };
}

async function refreshCounts() {
  const pending = await db.outbox.count();
  const stuck = await db.outbox.filter((e) => e.attempts >= STUCK_AFTER).count();
  setStatus({ pending, stuck });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function tableOf(name: SyncTable): Table<Row, string> {
  return (db as unknown as Record<string, Table<Row, string>>)[name];
}

/** PostgREST errors carry a code. A failed network request does not. */
function isNetworkError(err: { code?: string } | null | undefined): boolean {
  return !!err && !err.code;
}

function errorText(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

/** The server sets synced_at itself; never send ours. */
function forServer(payload: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...payload };
  delete copy.synced_at;
  return copy;
}

type SendResult = { ok: true } | { ok: false; offline: boolean; message: string };

async function send(table: SyncTable, rows: Record<string, unknown>[]): Promise<SendResult> {
  const query = LEDGER.has(table)
    ? supabase.from(table).upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
    : supabase.from(table).upsert(rows, { onConflict: 'id' });
  const { error } = await query;
  if (!error) return { ok: true };
  return { ok: false, offline: isNetworkError(error), message: error.message };
}

// ---------------------------------------------------------------------------
// PUSH
// ---------------------------------------------------------------------------

async function pushAll(): Promise<'ok' | 'offline'> {
  const skipThisRun = new Set<number>();   // entries rejected in this run

  for (;;) {
    const candidates = await db.outbox
      .orderBy('seq')
      .filter((e) => e.attempts < STUCK_AFTER && !skipThisRun.has(e.seq as number))
      .limit(PUSH_BATCH)
      .toArray();
    if (candidates.length === 0) return 'ok';

    // Take the run of entries that belong to the same table as the first one.
    const table = candidates[0].table;
    const batch: OutboxEntry[] = [];
    for (const e of candidates) {
      if (e.table !== table) break;
      batch.push(e);
    }

    // If a row was changed twice, only the newest copy needs to travel.
    const latest = new Map<string, OutboxEntry>();
    const seqsByRow = new Map<string, number[]>();
    for (const e of batch) {
      latest.set(e.row_id, e);
      seqsByRow.set(e.row_id, [...(seqsByRow.get(e.row_id) ?? []), e.seq as number]);
    }

    const whole = await send(table, [...latest.values()].map((e) => forServer(e.payload)));
    if (whole.ok) {
      await db.outbox.bulkDelete(batch.map((e) => e.seq as number));
      await refreshCounts();
      continue;
    }
    if (whole.offline) return 'offline';

    // The server rejected something. Find the bad row by sending rows one at a time.
    for (const [rowId, entry] of latest) {
      const seqs = seqsByRow.get(rowId) as number[];
      const one = await send(table, [forServer(entry.payload)]);
      if (one.ok) {
        await db.outbox.bulkDelete(seqs);
        continue;
      }
      if (one.offline) return 'offline';
      for (const seq of seqs) {
        skipThisRun.add(seq);
        await db.outbox
          .where('seq').equals(seq)
          .modify((e) => {
            e.attempts += 1;
            e.last_error = one.message;
          });
      }
      setStatus({ lastError: `${table}: ${one.message}` });
    }
    await refreshCounts();
  }
}

// ---------------------------------------------------------------------------
// PULL
// ---------------------------------------------------------------------------

/** The server no longer sends costs on these rows, so keep the ones already here. */
async function keepCosts(table: SyncTable, rows: Row[]): Promise<void> {
  const field = table === 'items' ? 'cost_price_kobo'
    : table === 'sale_lines' || table === 'stock_movements' ? 'unit_cost_kobo' : null;
  if (!field) return;
  const old = await tableOf(table).bulkGet(rows.map((r) => r.id));
  rows.forEach((r, i) => {
    if (r[field] === null) r[field] = (old[i] as unknown as Row | undefined)?.[field] ?? null;
  });
}

/** Costs live in protected tables. People without permission simply receive none. */
async function pullCosts(): Promise<void> {
  for (const table of ['item_costs', 'line_costs'] as const) {
    const key = `cursor:${table}`;
    const since = (await db.meta.get(key))?.value ?? EPOCH;
    let last = since;
    for (let from = 0; ; from += PULL_PAGE) {
      const { data, error } = await supabase.from(table).select('*').gte('synced_at', since)
        .order('synced_at', { ascending: true }).order('id', { ascending: true })
        .range(from, from + PULL_PAGE - 1);
      // The database script has not been run yet.
      if (error && (error.code === 'PGRST205' || error.code === '42P01')) return;
      if (error) throw error;
      for (const c of data ?? []) {
        const waiting = await db.outbox.where('row_id').equals(c.id).count();
        if (!waiting) {
          if (table === 'item_costs') await db.items.update(c.id, { cost_price_kobo: c.unit_cost_kobo });
          else if (c.source === 'sale_lines') await db.sale_lines.update(c.id, { unit_cost_kobo: c.unit_cost_kobo });
          else await db.stock_movements.update(c.id, { unit_cost_kobo: c.unit_cost_kobo });
        }
        last = c.synced_at;
      }
      if ((data?.length ?? 0) < PULL_PAGE) break;
    }
    await db.meta.put({ key, value: last });
  }
}

async function pullAll(): Promise<void> {
  for (const table of SYNC_ORDER) {
    const cursorKey = `cursor:${table}`;
    let cursor = (await db.meta.get(cursorKey))?.value ?? EPOCH;

    for (;;) {
      // gte (not gt) so rows sharing the cursor's exact timestamp are never missed.
      // Re-reading a boundary row is harmless: saving it again changes nothing.
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .gte('synced_at', cursor)
        .order('synced_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(PULL_PAGE);

      // Notes need a database script. Until it has been run, carry on with everything else.
      if (error && (table === 'notes' || table === 'note_events' || table === 'schedule_items' || table === 'occurrences' || table === 'attendance' || table === 'policies' || table === 'policy_changes' || table === 'shift_types' || table === 'roster_weeks' || table === 'roster_entries' || table === 'cash_counts' || table === 'stock_counts' || table === 'supplier_debts' || table === 'supplier_payments') && (error.code === 'PGRST205' || error.code === '42P01')) break;
      if (error) throw error;
      const rows = (data ?? []) as Row[];
      if (rows.length === 0) break;

      const local = tableOf(table);
      await db.transaction('rw', local, db.outbox, async () => {
        const ids = rows.map((r) => r.id);
        const unsent = new Set(
          (await db.outbox.where('row_id').anyOf(ids).toArray()).map((e) => e.row_id),
        );
        const fresh = rows.filter((r) => !unsent.has(r.id));
            await keepCosts(table, fresh);
    if (fresh.length) await local.bulkPut(fresh);
      });

      const last = rows[rows.length - 1].synced_at as string;
      const moved = last !== cursor;
      cursor = last;
      await db.meta.put({ key: cursorKey, value: cursor });

      if (rows.length < PULL_PAGE || !moved) break;
    }
  }
}

// ---------------------------------------------------------------------------
// Running it
// ---------------------------------------------------------------------------

let running = false;
let runAgain = false;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Ask for a sync soon. Many calls close together become one run. */
export function requestSync(delayMs = 1500): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    void syncNow();
  }, delayMs);
}

function backoffDelay(): number {
  return Math.min(5 * 60_000, 5_000 * 2 ** Math.min(failures, 6));
}

export async function syncNow(): Promise<void> {
  if (running) {
    runAgain = true;
    return;
  }
  running = true;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      setStatus({ phase: 'signed_out' });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatus({ phase: 'offline' });
      return;
    }

    setStatus({ phase: 'syncing' });
    const pushed = await pushAll();
    if (pushed === 'offline') {
      failures += 1;
      setStatus({ phase: 'offline' });
      requestSync(backoffDelay());
      return;
    }
    await pullAll();
    await pullCosts();

    failures = 0;
    const stillStuck = await db.outbox.filter((e) => e.attempts >= STUCK_AFTER).count();
    setStatus({
      phase: stillStuck > 0 ? 'error' : 'idle',
      lastSyncAt: new Date().toISOString(),
      lastError: stillStuck > 0 ? status.lastError : null,
    });
  } catch (err) {
    failures += 1;
    const offline = isNetworkError(err as { code?: string });
    setStatus({ phase: offline ? 'offline' : 'error', lastError: errorText(err) });
    requestSync(backoffDelay());
  } finally {
    running = false;
    await refreshCounts();
    if (runAgain) {
      runAgain = false;
      requestSync(0);
    }
  }
}

let started = false;

/**
 * Call once when the app starts (for example in main.tsx).
 * Syncs on start, when the network returns, when the app comes back to the screen,
 * shortly after every local write, and once a minute while open.
 * Returns a function that stops everything.
 */
export function startSync(): () => void {
  if (started) return () => {};
  started = true;

  const onOnline = () => requestSync(0);
  const onVisible = () => {
    if (document.visibilityState === 'visible') requestSync(0);
  };
  const onNewOutboxRow = () => {
    setTimeout(() => requestSync(), 0);
  };

  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);
  db.outbox.hook('creating', onNewOutboxRow);
  const interval = setInterval(() => requestSync(0), 5 * 60_000);
  const { data: authSub } = supabase.auth.onAuthStateChange(() => requestSync(0));

  void refreshCounts();
  requestSync(0);

  return () => {
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
    db.outbox.hook('creating').unsubscribe(onNewOutboxRow);
    clearInterval(interval);
    clearTimeout(timer);
    authSub.subscription.unsubscribe();
    started = false;
  };
}