import Dexie from 'dexie';
import { db, saveRow, stamp, todayLagos } from './db';
import { formatNaira } from './money';
import type {
  Customer, DebtWriteOff, Kobo, Payment, PaymentMethod, ReminderLog, Uuid,
} from './types';

// A customer's balance is never stored. It is always worked out from the ledger:
//   what they were sold  -  what they paid  -  what was written off.

const alive = <T extends { deleted_at: string | null }>(rows: T[]): T[] =>
  rows.filter((r) => !r.deleted_at);

/** Balance owed by every customer of the business (positive = they owe you). */
export async function customerBalances(businessId: Uuid): Promise<Map<Uuid, Kobo>> {
  const [sales, payments, writeOffs] = await Promise.all([
    db.sales.where('business_id').equals(businessId).toArray(),
    db.payments.where('business_id').equals(businessId).toArray(),
    db.debt_write_offs
      .where('[business_id+occurred_on]')
      .between([businessId, Dexie.minKey], [businessId, Dexie.maxKey])
      .toArray(),
  ]);
  const balances = new Map<Uuid, Kobo>();
  const add = (id: Uuid | null, amount: Kobo) => {
    if (id) balances.set(id, (balances.get(id) ?? 0) + amount);
  };
  for (const s of alive(sales)) add(s.customer_id, s.total_kobo);
  for (const p of alive(payments)) add(p.customer_id, -p.amount_kobo);
  for (const w of alive(writeOffs)) add(w.customer_id, -w.amount_kobo);
  return balances;
}

/** Balance for one customer. */
export async function balanceOf(customerId: Uuid): Promise<Kobo> {
  const [sales, payments, writeOffs] = await Promise.all([
    db.sales.where('customer_id').equals(customerId).toArray(),
    db.payments.where('customer_id').equals(customerId).toArray(),
    db.debt_write_offs.where('customer_id').equals(customerId).toArray(),
  ]);
  return (
    alive(sales).reduce((a, r) => a + r.total_kobo, 0) -
    alive(payments).reduce((a, r) => a + r.amount_kobo, 0) -
    alive(writeOffs).reduce((a, r) => a + r.amount_kobo, 0)
  );
}

/** Money received from a customer against what they owe (not tied to one sale). */
export async function recordDebtPayment(
  businessId: Uuid,
  customerId: Uuid,
  amount: Kobo,
  method: PaymentMethod,
): Promise<Payment> {
  if (!(amount > 0)) throw new Error('Enter an amount more than zero.');
  return db.transaction(
    'rw',
    [db.sales, db.payments, db.debt_write_offs, db.outbox, db.meta],
    async () => {
      const balance = await balanceOf(customerId);
      if (amount > balance) {
        throw new Error(`This customer only owes ${formatNaira(Math.max(balance, 0))}.`);
      }
      return saveRow(
        'payments',
        await stamp<Payment>(businessId, {
          customer_id: customerId,
          sale_id: null,
          amount_kobo: amount,
          method,
          occurred_on: todayLagos(),
          reverses_id: null,
          note: null,
        }),
      );
    },
  );
}

/** The owner gives up on a debt. It becomes a loss in the profit and loss report. */
export async function writeOffDebt(
  businessId: Uuid,
  customerId: Uuid,
  amount: Kobo,
  reason: string,
): Promise<DebtWriteOff> {
  if (!(amount > 0)) throw new Error('Enter an amount more than zero.');
  return db.transaction(
    'rw',
    [db.sales, db.payments, db.debt_write_offs, db.outbox, db.meta],
    async () => {
      const balance = await balanceOf(customerId);
      if (amount > balance) {
        throw new Error(`This customer only owes ${formatNaira(Math.max(balance, 0))}.`);
      }
      return saveRow(
        'debt_write_offs',
        await stamp<DebtWriteOff>(businessId, {
          customer_id: customerId,
          amount_kobo: amount,
          occurred_on: todayLagos(),
          reason: reason.trim() || null,
        }),
      );
    },
  );
}

export async function updateCustomerPhone(customer: Customer, phone: string): Promise<void> {
  await db.transaction('rw', [db.customers, db.outbox], async () => {
    await saveRow('customers', { ...customer, phone: phone.trim() || null });
  });
}

// ---------------------------------------------------------------------------
// WhatsApp reminders (free click-to-chat link; opens the owner's own WhatsApp)
// ---------------------------------------------------------------------------

/** "0803 123 4567" or "+234 803..." -> "2348031234567". Returns null if it does not look right. */
export function normalizeNigerianPhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('234')) {
    // already in international form
  } else if (digits.startsWith('0')) {
    digits = '234' + digits.slice(1);
  } else if (digits.length === 10) {
    digits = '234' + digits;
  }
  return digits.length >= 12 && digits.length <= 15 ? digits : null;
}

export function reminderMessage(customerName: string, businessName: string, balance: Kobo): string {
  return (
    `Hello ${customerName}, this is a polite reminder from ${businessName}. ` +
    `You have an unpaid balance of ${formatNaira(balance)}. ` +
    `Please pay when you can. Thank you.\n\nSent with BizBook`
  );
}

export function whatsappLink(phone: string, message: string): string | null {
  const number = normalizeNigerianPhone(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export async function logReminder(
  businessId: Uuid,
  customerId: Uuid,
  message: string,
): Promise<void> {
  await db.transaction('rw', [db.reminders_log, db.outbox, db.meta], async () => {
    await saveRow(
      'reminders_log',
      await stamp<ReminderLog>(businessId, {
        customer_id: customerId,
        channel: 'whatsapp',
        message,
        sent_at: new Date().toISOString(),
      }),
    );
  });
}
/** A plain-words warning when a new debt would take a customer over their credit limit. */
export async function creditLimitProblem(customerId: Uuid, newDebt: Kobo): Promise<string | null> {
  const customer = await db.customers.get(customerId);
  const limit = customer?.credit_limit_kobo;
  if (!customer || !limit || newDebt <= 0) return null;
  const after = (await balanceOf(customerId)) + newDebt;
  return after > limit
    ? `${customer.name} would owe ${formatNaira(after)}, which is over their limit of ${formatNaira(limit)}.`
    : null;
}
