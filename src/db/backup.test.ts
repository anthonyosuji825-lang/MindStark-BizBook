import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./sync', () => ({ requestSync: vi.fn() }));

import { db } from './db';
import { recordSale } from './actions';
import { addExpense } from './expenses';
import { ago, backupFile, countRows, createBackup, isStale, readBackup, restoreBackup } from './backup';
import { customer, makeBusiness, product, resetDb } from '../test/helpers';

const B = 'biz-1';

async function seed() {
  const item = await product(B);
  const c = await customer(B);
  await recordSale(B, { lines: [{ item, quantity: 2, unit_price_kobo: 500_000 }], customerId: c.id, paid_kobo: 400_000, method: 'cash' });
  await addExpense(B, 'Rent', 100_000);
}

beforeEach(async () => {
  await resetDb();
  await makeBusiness(B);
});

describe('backup', () => {
  it('round-trips everything into an empty device', async () => {
    await seed();
    const biz = (await db.businesses.get(B))!;
    const backup = await createBackup(biz);
    const file = backupFile(backup);
    expect(file.name).toMatch(/^BizBook-backup-Test-Shop-\d{4}-\d\d-\d\d\.json$/);
    const total = countRows(backup);
    expect(total).toBeGreaterThan(8);

    await resetDb();
    await makeBusiness(B);
    const res = await restoreBackup(await readBackup(file), B);
    expect(res.added).toBeGreaterThan(0);
    expect(await db.sales.count()).toBe(1);
    expect(await db.sale_lines.count()).toBe(1);
    expect(await db.payments.count()).toBe(1);
    expect(await db.expenses.count()).toBe(1);
    expect(await db.stock_movements.count()).toBe(2);
  });

  it('is idempotent and never overwrites newer local work', async () => {
    await seed();
    const backup = await createBackup((await db.businesses.get(B))!);
    const again = await restoreBackup(backup, B);
    expect(again.added).toBe(0);
    expect(again.updated).toBe(0);

    const item = (await db.items.toArray())[0];
    await db.items.put({ ...item, name: 'Renamed later', updated_at: new Date(Date.now() + 60_000).toISOString() });
    await restoreBackup(backup, B);
    expect((await db.items.get(item.id))!.name).toBe('Renamed later');
  });

  it('replaces older local rows', async () => {
    await seed();
    const backup = await createBackup((await db.businesses.get(B))!);
    const item = (await db.items.toArray())[0];
    backup.tables.items![0] = { ...(backup.tables.items![0] as Record<string, unknown>), name: 'From backup', updated_at: new Date(Date.now() + 60_000).toISOString() } as never;
    const res = await restoreBackup(backup, B);
    expect(res.updated).toBe(1);
    expect((await db.items.get(item.id))!.name).toBe('From backup');
  });

  it('leaves other businesses out of the file', async () => {
    await seed();
    await makeBusiness('biz-2', 'Other');
    await product('biz-2', { name: 'Secret' });
    const backup = await createBackup((await db.businesses.get(B))!);
    expect(JSON.stringify(backup)).not.toContain('Secret');
  });

  it('refuses a backup of another business', async () => {
    await seed();
    const backup = await createBackup((await db.businesses.get(B))!);
    await makeBusiness('biz-2', 'Other');
    await expect(restoreBackup(backup, 'biz-2')).rejects.toThrow(/Test Shop/);
  });

  it('rejects files that are not backups', async () => {
    const f = (s: string) => new File([s], 'x.json');
    await expect(readBackup(f('not json'))).rejects.toThrow(/not a BizBook backup/);
    await expect(readBackup(f('{"hello":1}'))).rejects.toThrow(/not a BizBook backup/);
    await expect(readBackup(f(JSON.stringify({ app: 'bizbook', format: 99, business_id: 'x', tables: {} })))).rejects.toThrow(/newer version/);
    await expect(readBackup(f(JSON.stringify({ app: 'bizbook', format: 1, business_id: 'x', tables: { sales: [{ nope: 1 }] } })))).rejects.toThrow(/damaged/);
  });

  it('describes age and staleness', () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    expect(ago(daysAgo(0))).toBe('today');
    expect(ago(daysAgo(1))).toBe('yesterday');
    expect(ago(daysAgo(5))).toBe('5 days ago');
    expect(ago(daysAgo(65))).toBe('2 months ago');
    expect(isStale(null)).toBe(true);
    expect(isStale(daysAgo(3))).toBe(false);
    expect(isStale(daysAgo(20))).toBe(true);
  });
});
