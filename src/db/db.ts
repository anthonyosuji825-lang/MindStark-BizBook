import Dexie, { type Table } from 'dexie';
import type {
  Business, Member, Customer, Staff, Policy, PolicyChange, ShiftType, RosterWeek, RosterEntry, CashCount, StockCount, SupplierDebt, SupplierPayment, Item, ItemUnit, Sale, SaleLine, Payment, Job,
  Purchase, StockMovement, Expense, OwnerDrawing, DebtWriteOff, ReminderLog, Note, NoteEvent, ScheduleItem, Occurrence, Attendance,
  OutboxEntry, MetaEntry, TemplateDef, SyncTable, SyncFields, Uuid, IsoDate,
} from './types';

export class BizBookDB extends Dexie {
  businesses!: Table<Business, Uuid>;
  members!: Table<Member, Uuid>;
  customers!: Table<Customer, Uuid>;
  staff!: Table<Staff, Uuid>;
  items!: Table<Item, Uuid>;
  item_units!: Table<ItemUnit, Uuid>;
  sales!: Table<Sale, Uuid>;
  sale_lines!: Table<SaleLine, Uuid>;
  payments!: Table<Payment, Uuid>;
  jobs!: Table<Job, Uuid>;
  purchases!: Table<Purchase, Uuid>;
  stock_movements!: Table<StockMovement, Uuid>;
  expenses!: Table<Expense, Uuid>;
  owner_drawings!: Table<OwnerDrawing, Uuid>;
  debt_write_offs!: Table<DebtWriteOff, Uuid>;
  reminders_log!: Table<ReminderLog, Uuid>;
  notes!: Table<Note, Uuid>;
  note_events!: Table<NoteEvent, Uuid>;
  schedule_items!: Table<ScheduleItem, Uuid>;
  occurrences!: Table<Occurrence, Uuid>;
  attendance!: Table<Attendance, Uuid>;
  policies!: Table<Policy, Uuid>;
  policy_changes!: Table<PolicyChange, Uuid>;
  shift_types!: Table<ShiftType, Uuid>;
  roster_weeks!: Table<RosterWeek, Uuid>;
  roster_entries!: Table<RosterEntry, Uuid>;
  cash_counts!: Table<CashCount, Uuid>;
  supplier_debts!: Table<SupplierDebt, Uuid>;
  supplier_payments!: Table<SupplierPayment, Uuid>;
  stock_counts!: Table<StockCount, Uuid>;
  templates!: Table<TemplateDef, string>;
  outbox!: Table<OutboxEntry, number>;
  meta!: Table<MetaEntry, string>;

  constructor() {
    super('bizbook');
    // Only fields we query by are indexed. Keep this list lean for low-end phones.
    this.version(1).stores({
      businesses: 'id',
      members: 'id, business_id, user_id',
      customers: 'id, business_id, [business_id+name]',
      staff: 'id, business_id',
      items: 'id, business_id, [business_id+kind], [business_id+name]',
      item_units: 'id, item_id',
      sales: 'id, business_id, customer_id, [business_id+occurred_on]',
      sale_lines: 'id, sale_id, item_id',
      payments: 'id, business_id, customer_id, sale_id, [business_id+occurred_on]',
      jobs: 'id, business_id, customer_id, [business_id+status], [business_id+due_on]',
      purchases: 'id, item_id, [business_id+occurred_on]',
      stock_movements: 'id, item_id, [business_id+occurred_on]',
      expenses: 'id, business_id, [business_id+occurred_on]',
      owner_drawings: 'id, [business_id+occurred_on]',
      debt_write_offs: 'id, customer_id, [business_id+occurred_on]',
      reminders_log: 'id, customer_id',
      templates: 'key',
      outbox: '++seq, table, row_id',
      meta: 'key',
    });
    this.version(2).stores({
      notes: 'id, business_id, created_by',
      note_events: 'id, business_id, note_id',
    });
    this.version(3).stores({
      schedule_items: 'id, business_id, [business_id+starts_at]',
    });
    this.version(4).stores({
      occurrences: 'id, business_id, [business_id+started_at]',
    });
    this.version(5).stores({
      attendance: 'id, business_id, user_id, [business_id+clock_in_at]',
    });
    this.version(6).stores({
      policies: 'id, business_id, [business_id+category]',
      policy_changes: 'id, business_id, policy_id, [business_id+status]',
    });
    this.version(7).stores({
      shift_types: 'id, business_id',
      roster_weeks: 'id, business_id, [business_id+week_start]',
      roster_entries: 'id, business_id, user_id, [business_id+work_date]',
    });
    this.version(8).stores({
      cash_counts: 'id, business_id, [business_id+count_date]',
    });
    this.version(9).stores({
      stock_counts: 'id, business_id, [business_id+status]',
    });
    this.version(10).stores({
      supplier_debts: 'id, business_id, [business_id+due_on]',
      supplier_payments: 'id, business_id, debt_id',
    });
  }
}

export const db = new BizBookDB();

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

/** Stable id for this phone/browser. Stored once, stamped on every row. */
export async function getDeviceId(): Promise<string> {
  const found = await db.meta.get('device_id');
  if (found) return found.value;
  const value = crypto.randomUUID();
  await db.meta.put({ key: 'device_id', value });
  return value;
}

/** Business-local calendar date (Nigeria is UTC+1, no daylight saving). */
export function todayLagos(d: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(d);
}

// ---------------------------------------------------------------------------
// Writing rows. Every write goes through here so that the row and its outbox
// entry are saved in ONE transaction: a crash can never leave one without the other.
// ---------------------------------------------------------------------------

type NewRow<T> = Omit<T, keyof SyncFields> & Partial<SyncFields>;

export async function stamp<T extends object>(
  businessId: Uuid | null,
  fields: NewRow<T>,
): Promise<T> {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    ...(businessId ? { business_id: businessId } : {}),
    created_at: now,
    updated_at: now,
    deleted_at: null,
    device_id: await getDeviceId(),
    ...fields,
  } as unknown as T;
}

/** Save a row locally and queue it for upload. Use inside db.transaction(). */
export async function saveRow<T extends { id: Uuid }>(
  table: SyncTable,
  row: T,
): Promise<T> {
  const toSave = { ...row, updated_at: new Date().toISOString() } as T;
  await (db as unknown as Record<string, Table<T, Uuid>>)[table].put(toSave);
  await db.outbox.add({
    table,
    row_id: toSave.id,
    op: 'upsert',
    payload: toSave as unknown as Record<string, unknown>,
    attempts: 0,
    last_error: null,
    created_at: new Date().toISOString(),
  });
  return toSave;
}

/** Tables that hold money. Their rows are never edited; use reverse() below. */
export const LEDGER_TABLES: SyncTable[] = [
  'sales', 'sale_lines', 'payments', 'purchases', 'stock_movements',
  'expenses', 'owner_drawings', 'debt_write_offs', 'notes', 'note_events',
];

/**
 * Correct a ledger row by adding a reversal: same row with money and quantity
 * negated and reverses_id pointing at the original. Totals then just add up.
 * (A full "void a sale" flow reverses the sale, its lines, its payments and its
 * stock movements together, in one transaction.)
 */
export async function reverseRow<T extends { id: Uuid }>(
  table: 'sales' | 'payments' | 'expenses' | 'purchases' | 'supplier_debts' | 'supplier_payments',
  original: T & Record<string, unknown>,
  patch: Record<string, unknown> = {},
): Promise<T> {
  const negate = (k: string, v: unknown) =>
    ['total_kobo', 'amount_kobo', 'quantity'].includes(k) && typeof v === 'number' ? -v : v;
  const copy = Object.fromEntries(
    Object.entries(original).map(([k, v]) => [k, negate(k, v)]),
  );
  const now = new Date().toISOString();
  const reversal = {
    ...copy,
    id: crypto.randomUUID(),
    reverses_id: original.id,
    created_at: now,
    updated_at: now,
    device_id: await getDeviceId(),
    ...patch,
  } as unknown as T;
  return saveRow(table, reversal);
}
/** Removes everything this phone holds for a business, for when the person has been removed from it. */
export async function purgeBusiness(businessId: string): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      if (table.name === 'meta') continue;
      if (table.name === 'outbox') {
        await db.outbox.filter((e) => e.payload.business_id === businessId || (e.table === 'businesses' && e.row_id === businessId)).delete();
      } else if (table.name === 'businesses') {
        await table.where('id').equals(businessId).delete();
      } else {
        await table.filter((r: { business_id?: string }) => r.business_id === businessId).delete();
      }
    }
  });
}
