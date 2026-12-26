import { db } from './db';
import type { Business, SyncTable, Uuid } from './types';
import { requestSync } from './sync';

/**
 * A backup is one JSON file holding every record of ONE business. It can be saved to
 * WhatsApp, email or Drive, and loaded back later. Loading only adds records that are
 * missing and replaces ones that are older. It never overwrites newer work.
 */

const FORMAT = 1;

/** Tables that carry business_id themselves. */
const OWN: SyncTable[] = [
  'customers', 'staff', 'items', 'sales', 'payments', 'jobs', 'purchases',
  'stock_movements', 'expenses', 'owner_drawings', 'debt_write_offs', 'notes', 'note_events', 'schedule_items', 'occurrences', 'attendance', 'policies', 'policy_changes', 'shift_types', 'roster_weeks', 'roster_entries', 'cash_counts', 'stock_counts', 'supplier_debts', 'supplier_payments',
];
/** Tables that belong to a parent row: [table, parent table, column that points at it]. */
const CHILD: [SyncTable, SyncTable, string][] = [
  ['item_units', 'items', 'item_id'],
  ['sale_lines', 'sales', 'sale_id'],
  ['reminders_log', 'customers', 'customer_id'],
];
const ALL: SyncTable[] = ['businesses', ...OWN, ...CHILD.map((c) => c[0])];

type Row = { id: Uuid; updated_at: string } & Record<string, unknown>;
type Tables = Partial<Record<SyncTable, Row[]>>;

export interface Backup {
  app: 'bizbook';
  format: number;
  created_at: string;
  business_id: Uuid;
  business_name: string;
  tables: Tables;
}

const table = (name: SyncTable) => (db as unknown as Record<string, import('dexie').Table<Row, Uuid>>)[name];
const lastKey = (businessId: Uuid) => `last_backup:${businessId}`;

export async function createBackup(business: Business): Promise<Backup> {
  const tables: Tables = {};
  tables.businesses = [business as unknown as Row];
  for (const name of OWN) tables[name] = (await table(name).toArray()).filter((r) => r.business_id === business.id);
  for (const [name, parent, column] of CHILD) {
    const ids = new Set((tables[parent] ?? []).map((r) => r.id));
    tables[name] = (await table(name).toArray()).filter((r) => ids.has(r[column] as Uuid));
  }
  return { app: 'bizbook', format: FORMAT, created_at: new Date().toISOString(), business_id: business.id, business_name: business.name, tables };
}

export function backupFile(b: Backup): File {
  const safe = b.business_name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, '-') || 'business';
  const day = b.created_at.slice(0, 10);
  return new File([JSON.stringify(b)], `BizBook-backup-${safe}-${day}.json`, { type: 'application/json' });
}

export async function markBackedUp(businessId: Uuid): Promise<void> {
  await db.meta.put({ key: lastKey(businessId), value: new Date().toISOString() });
}

export async function lastBackupAt(businessId: Uuid): Promise<string | null> {
  return (await db.meta.get(lastKey(businessId)))?.value ?? null;
}

export function countRows(b: Backup): number {
  return ALL.reduce((sum, t) => sum + (b.tables[t]?.length ?? 0), 0);
}

/** Reads a chosen file and checks it really is a BizBook backup. Throws a readable message if not. */
export async function readBackup(file: File): Promise<Backup> {
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('That file is not a BizBook backup.');
  }
  const b = data as Partial<Backup>;
  if (!b || b.app !== 'bizbook' || typeof b.business_id !== 'string' || !b.tables || typeof b.tables !== 'object') {
    throw new Error('That file is not a BizBook backup.');
  }
  if (typeof b.format !== 'number' || b.format > FORMAT) throw new Error('This backup was made by a newer version of BizBook. Update the app and try again.');
  for (const t of ALL) {
    const rows = b.tables[t];
    if (rows === undefined) continue;
    if (!Array.isArray(rows) || rows.some((r) => !r || typeof r.id !== 'string' || typeof r.updated_at !== 'string')) {
      throw new Error('This backup file is damaged.');
    }
  }
  return b as Backup;
}

export interface RestoreResult { added: number; updated: number; kept: number }

/** Puts a backup's records back. Missing ones are added, older ones replaced, newer ones left alone. */
export async function restoreBackup(b: Backup, businessId: Uuid): Promise<RestoreResult> {
  if (b.business_id !== businessId) throw new Error(`This backup is for ${b.business_name || 'a different business'}. Open that business first, then load it.`);
  const result: RestoreResult = { added: 0, updated: 0, kept: 0 };
  const stores = ALL.map((t) => table(t));
  await db.transaction('rw', [...stores, db.outbox], async () => {
    for (const name of ALL) {
      const t = table(name);
      for (const row of b.tables[name] ?? []) {
        const local = await t.get(row.id);
        if (local && local.updated_at >= row.updated_at) { result.kept += 1; continue; }
        await t.put(row);
        await db.outbox.add({
          table: name, row_id: row.id, op: 'upsert', payload: row as unknown as Record<string, unknown>,
          attempts: 0, last_error: null, created_at: new Date().toISOString(),
        });
        if (local) result.updated += 1; else result.added += 1;
      }
    }
  });
  requestSync(0);
  return result;
}

/** "today", "3 days ago", "2 months ago" */
export function ago(iso: string): string {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  const m = Math.floor(days / 30);
  return `${m} ${m === 1 ? 'month' : 'months'} ago`;
}

/** True when there is no backup, or the last one is more than two weeks old. */
export function isStale(last: string | null): boolean {
  return !last || Date.now() - Date.parse(last) > 14 * 86_400_000;
}
