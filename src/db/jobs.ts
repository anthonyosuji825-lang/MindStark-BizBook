import { addCustomer, recordSale } from './actions';
import { db, saveRow, stamp } from './db';
import type { Business, Item, Job, Kobo, PaymentMethod, Sale, Uuid } from './types';
import { templateKey } from '../lib/businessTypes';

export interface JobLine { item: Item; quantity: number; unit_price_kobo: Kobo }

export interface NewJob {
  customerId?: Uuid;
  newCustomer?: { name: string; phone: string };
  lines: JobLine[];                 // one job can hold several services
  paid_kobo: Kobo;                  // the deposit
  method: PaymentMethod;
  due_on: string | null;
  notes: string;
}

export const jobTotal = (lines: JobLine[]): Kobo => lines.reduce((sum, l) => sum + Math.round(l.quantity * l.unit_price_kobo), 0);

/** "2 × Shirt, 1 × Trousers" */
export const describeLines = (lines: JobLine[]): string => lines.map((l) => `${l.quantity} × ${l.item.name}`).join(', ');

/**
 * Records the work as a sale (the deposit is money received, the rest is owed) and a job to
 * track until the customer collects it. Everything is saved together or not at all.
 */
export async function createJob(business: Business, input: NewJob): Promise<{ job: Job; sale: Sale }> {
  if (input.lines.length === 0) throw new Error('Add at least one service.');
  if (!input.customerId && !input.newCustomer?.name.trim()) throw new Error('Choose a customer or enter a new name.');
  return db.transaction('rw', [db.customers, db.sales, db.sale_lines, db.stock_movements, db.payments, db.jobs, db.outbox, db.meta], async () => {
    const who = input.customerId ?? (await addCustomer(business.id, input.newCustomer!.name, input.newCustomer!.phone)).id;
    const sale = await recordSale(business.id, {
      lines: input.lines.map((l) => ({ item: l.item, quantity: l.quantity, unit_price_kobo: l.unit_price_kobo })),
      customerId: who, paid_kobo: input.paid_kobo, method: input.method,
    });
    const type = templateKey(business.business_type);
    const job = await saveRow('jobs', await stamp<Job>(business.id, {
      customer_id: who, sale_id: sale.id,
      job_type: type === 'laundry' ? 'laundry' : type === 'tailor' ? 'tailoring' : 'other',
      status: 'received', ticket_no: null,
      description: `${describeLines(input.lines)}${input.notes.trim() ? `. ${input.notes.trim()}` : ''}`,
      details: {}, scheduled_at: null, due_on: input.due_on || null, collected_at: null,
    }));
    return { job, sale };
  });
}
