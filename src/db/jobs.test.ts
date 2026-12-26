import { beforeEach, describe, expect, it } from 'vitest';
import { addCustomer } from './actions';
import { balanceOf } from './debts';
import { db } from './db';
import { createJob, describeLines, jobTotal } from './jobs';
import { makeBusiness, product, resetDb } from '../test/helpers';

const B = 'biz-1';

beforeEach(async () => {
  await resetDb();
  await makeBusiness(B);
});

describe('jobs with several services', () => {
  it('one job holds every service, and the sale adds them up', async () => {
    const business = (await db.businesses.get(B))!;
    const shirt = await product(B, { name: 'Shirt', sell_price_kobo: 150_000, kind: 'service' });
    const trousers = await product(B, { name: 'Trousers', sell_price_kobo: 200_000, kind: 'service' });
    const customer = await addCustomer(B, 'Ngozi', '0803');
    const lines = [
      { item: shirt, quantity: 3, unit_price_kobo: 150_000 },
      { item: trousers, quantity: 1, unit_price_kobo: 200_000 },
    ];
    expect(jobTotal(lines)).toBe(650_000);
    expect(describeLines(lines)).toBe('3 × Shirt, 1 × Trousers');

    const { job, sale } = await createJob(business, { customerId: customer.id, lines, paid_kobo: 300_000, method: 'cash', due_on: '2026-12-30', notes: 'No starch' });

    expect(sale.total_kobo).toBe(650_000);
    expect((await db.sale_lines.where('sale_id').equals(sale.id).toArray()).length).toBe(2);
    expect(job.description).toBe('3 × Shirt, 1 × Trousers. No starch');
    expect(job.status).toBe('received');
    expect(job.due_on).toBe('2026-12-30');
    // The deposit is money received and the rest is owed.
    expect(await balanceOf(customer.id)).toBe(350_000);
  });

  it('can start a brand new customer at the same time', async () => {
    const business = (await db.businesses.get(B))!;
    const item = await product(B, { name: 'Gown', sell_price_kobo: 500_000, kind: 'service' });
    const { job } = await createJob(business, {
      newCustomer: { name: 'Ada', phone: '0801' }, lines: [{ item, quantity: 1, unit_price_kobo: 500_000 }],
      paid_kobo: 0, method: 'cash', due_on: null, notes: '',
    });
    const who = await db.customers.get(job.customer_id!);
    expect(who?.name).toBe('Ada');
    expect(await balanceOf(who!.id)).toBe(500_000);
  });

  it('refuses a job with no services or no customer', async () => {
    const business = (await db.businesses.get(B))!;
    const item = await product(B, { name: 'Shirt', kind: 'service' });
    await expect(createJob(business, { customerId: 'x', lines: [], paid_kobo: 0, method: 'cash', due_on: null, notes: '' })).rejects.toThrow(/at least one service/);
    await expect(createJob(business, { lines: [{ item, quantity: 1, unit_price_kobo: 100 }], paid_kobo: 0, method: 'cash', due_on: null, notes: '' })).rejects.toThrow(/customer/i);
    expect(await db.jobs.count()).toBe(0);
  });
});
