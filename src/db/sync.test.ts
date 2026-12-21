import { beforeEach, describe, expect, it, vi } from 'vitest';

type R = Record<string, unknown> & { id: string; synced_at?: string };

// A tiny in-memory stand-in for Supabase, so the sync engine can be exercised without a network.
const server = vi.hoisted(() => {
  const s = {
    tables: {} as Record<string, Record<string, Record<string, unknown>>>,
    clock: 0,
    session: true as boolean,
    mode: 'ok' as 'ok' | 'network' | 'reject',
    rejectId: '' as string,
    upserts: [] as { table: string; n: number; ignore: boolean }[],
    stamp() { s.clock += 1; return new Date(Date.UTC(2026, 0, 1, 0, 0, s.clock)).toISOString(); },
    reset() { s.tables = {}; s.clock = 0; s.session = true; s.mode = 'ok'; s.rejectId = ''; s.upserts = []; },
    put(table: string, row: Record<string, unknown>) {
      (s.tables[table] ??= {})[row.id as string] = { ...row, synced_at: s.stamp() };
    },
  };
  return s;
});

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: server.session ? { user: {} } : null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    from(table: string) {
      return {
        upsert(rows: R[], opts: { ignoreDuplicates?: boolean }) {
          return {
            then(res: (v: { error: unknown }) => unknown) {
              server.upserts.push({ table, n: rows.length, ignore: !!opts.ignoreDuplicates });
              if (server.mode === 'network') return res({ error: { message: 'Failed to fetch' } });
              if (server.mode === 'reject' && rows.some((r) => r.id === server.rejectId)) {
                return res({ error: { code: '23514', message: 'check violation' } });
              }
              for (const r of rows) {
                const have = server.tables[table]?.[r.id];
                if (have && opts.ignoreDuplicates) continue;
                server.put(table, r);
              }
              return res({ error: null });
            },
          };
        },
        select() {
          let since = '';
          let from = 0;
          let to = Infinity;
          const q = {
            gte(_c: string, v: string) { since = v; return q; },
            order() { return q; },
            limit(n: number) { to = n - 1; return q; },
            range(a: number, b: number) { from = a; to = b; return q; },
            then(res: (v: { data: unknown; error: unknown }) => unknown) {
              if (table === 'item_costs' || table === 'line_costs') return res({ data: [], error: { code: 'PGRST205', message: 'missing' } });
              const rows = Object.values(server.tables[table] ?? {})
                .filter((r) => (r.synced_at as string) >= since)
                .sort((a, b) => String(a.synced_at).localeCompare(String(b.synced_at)) || String(a.id).localeCompare(String(b.id)));
              return res({ data: rows.slice(from, to + 1), error: null });
            },
          };
          return q;
        },
      };
    },
  },
}));

import { db } from './db';
import { recordSale } from './actions';
import { syncNow, subscribeSyncStatus, type SyncStatus } from './sync';
import { makeBusiness, product, resetDb } from '../test/helpers';

const B = 'biz-1';
let status: SyncStatus;
subscribeSyncStatus((s) => { status = s; });

async function sellOne() {
  const item = await product(B);
  await recordSale(B, { lines: [{ item, quantity: 1, unit_price_kobo: 500_000 }], customerId: null, paid_kobo: 500_000, method: 'cash' });
}

beforeEach(async () => {
  server.reset();
  await resetDb();
  await makeBusiness(B);
});

describe('sync engine', () => {
  it('pushes everything and empties the outbox', async () => {
    await sellOne();
    expect(await db.outbox.count()).toBeGreaterThan(0);
    await syncNow();
    expect(await db.outbox.count()).toBe(0);
    expect(Object.keys(server.tables.sales ?? {}).length).toBe(1);
    expect(Object.keys(server.tables.sale_lines ?? {}).length).toBe(1);
    expect(Object.keys(server.tables.payments ?? {}).length).toBe(1);
    expect(status.phase).toBe('idle');
    expect(status.pending).toBe(0);
  });

  it('uses insert-once for money tables and upsert for the rest', async () => {
    await sellOne();
    await syncNow();
    expect(server.upserts.filter((u) => u.table === 'sales').every((u) => u.ignore)).toBe(true);
    expect(server.upserts.filter((u) => u.table === 'items').every((u) => !u.ignore)).toBe(true);
  });

  it('goes offline without losing anything, then catches up', async () => {
    await sellOne();
    const queued = await db.outbox.count();
    server.mode = 'network';
    await syncNow();
    expect(status.phase).toBe('offline');
    expect(await db.outbox.count()).toBe(queued);
    server.mode = 'ok';
    await syncNow();
    expect(await db.outbox.count()).toBe(0);
    expect(Object.keys(server.tables.sales).length).toBe(1);
  });

  it('retrying after a dropped connection never duplicates a sale', async () => {
    await sellOne();
    await syncNow();
    const sale = (await db.sales.toArray())[0];
    await db.outbox.add({ table: 'sales', row_id: sale.id, op: 'upsert', payload: { ...sale, total_kobo: 1 } as never, attempts: 0, last_error: null, created_at: new Date().toISOString() });
    await syncNow();
    expect(Object.keys(server.tables.sales).length).toBe(1);
    expect((server.tables.sales[sale.id] as { total_kobo: number }).total_kobo).toBe(500_000);
  });

  it('parks a row the server rejects, but still sends the rest', async () => {
    await sellOne();
    const bad = (await db.payments.toArray())[0];
    server.mode = 'reject';
    server.rejectId = bad.id;
    for (let i = 0; i < 9; i += 1) await syncNow();
    expect(server.tables.sales).toBeTruthy();
    expect(Object.keys(server.tables.payments ?? {}).length).toBe(0);
    expect(status.stuck).toBe(1);
    expect(status.phase).toBe('error');
    expect(status.lastError).toMatch(/payments/);
  });

  it('does nothing while signed out', async () => {
    await sellOne();
    server.session = false;
    await syncNow();
    expect(status.phase).toBe('signed_out');
    expect(await db.outbox.count()).toBeGreaterThan(0);
  });

  it('pulls rows made on another device', async () => {
    server.put('customers', { id: 'c-remote', business_id: B, name: 'Remote Rita', phone: null, credit_limit_kobo: null, created_at: 'x', updated_at: 'x', deleted_at: null, device_id: 'other' });
    await syncNow();
    expect((await db.customers.get('c-remote'))?.name).toBe('Remote Rita');
  });

  it('never overwrites a local row that has an unsent change', async () => {
    const item = await product(B);
    await syncNow();
    server.put('items', { ...item, name: 'Server name' });
    await db.items.put({ ...item, name: 'Local edit' });
    await db.outbox.add({ table: 'items', row_id: item.id, op: 'upsert', payload: { ...item, name: 'Local edit' } as never, attempts: 0, last_error: null, created_at: new Date().toISOString() });
    server.mode = 'network';
    await syncNow();
    expect((await db.items.get(item.id))!.name).toBe('Local edit');
  });

  it('pulls more than one page and keeps a cursor so the second run fetches nothing new', async () => {
    for (let i = 0; i < 620; i += 1) {
      server.put('customers', { id: `c-${String(i).padStart(4, '0')}`, business_id: B, name: `C${i}`, phone: null, credit_limit_kobo: null, created_at: 'x', updated_at: 'x', deleted_at: null, device_id: 'o' });
    }
    await syncNow();
    expect(await db.customers.count()).toBe(620);
    expect((await db.meta.get('cursor:customers'))?.value).toBeTruthy();
    await syncNow();
    expect(await db.customers.count()).toBe(620);
  });

  it('keeps a locally known cost when the server sends none', async () => {
    const item = await product(B);
    await syncNow();
    server.put('items', { ...item, cost_price_kobo: null, name: 'Renamed remotely' });
    await syncNow();
    const now = (await db.items.get(item.id))!;
    expect(now.name).toBe('Renamed remotely');
    expect(now.cost_price_kobo).toBe(300_000);
  });
});
