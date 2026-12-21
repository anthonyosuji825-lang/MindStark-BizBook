import { db, stamp } from '../db/db';
import { addCustomer, addItem, type NewItemInput } from '../db/actions';
import type { Business, Customer, Item } from '../db/types';

/** Wipes every table so each test starts from nothing. */
export async function resetDb(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
}

export async function makeBusiness(id = 'biz-1', name = 'Test Shop'): Promise<Business> {
  const row = await stamp<Business>(null, {
    name, business_type: 'retail', template_keys: [], phone: null, address: null, currency: 'NGN', language: 'en',
  } as never);
  const business = { ...row, id } as Business;
  await db.businesses.put(business);
  return business;
}

export const product = (businessId: string, over: Partial<NewItemInput> = {}): Promise<Item> =>
  addItem(businessId, { name: 'Charger', base_unit: 'piece', sell_price_kobo: 500_000, cost_price_kobo: 300_000, opening_qty: 10, reorder_level: 3, ...over });

export const customer = (businessId: string, name = 'Ada'): Promise<Customer> => addCustomer(businessId, name, '08031234567');
