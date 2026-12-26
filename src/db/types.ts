// BizBook data types. These mirror supabase/schema.sql one to one.
// Money is always an integer number of kobo (1 naira = 100 kobo).

export type Uuid = string;
export type Kobo = number;      // integer, never a float
export type IsoDate = string;   // 'YYYY-MM-DD', business-local date used for reports
export type IsoTime = string;   // full ISO timestamp

/** Fields on every synced row except `businesses` (which has no business_id). */
export interface SyncFields {
  id: Uuid;
  business_id: Uuid;
  created_at: IsoTime;
  updated_at: IsoTime;
  deleted_at: IsoTime | null;
  device_id: string;
  created_by?: Uuid | null;      // filled in by the server
  synced_at?: IsoTime;           // set by the server; used as the pull cursor
}

export type PaymentMethod = 'cash' | 'transfer' | 'pos';
export type ItemKind = 'product' | 'service';
export type JobType = 'tailoring' | 'laundry' | 'booking' | 'other';

export interface Business extends Omit<SyncFields, 'business_id'> {
  name: string;
  business_type: string;
  template_keys: string[];
  phone: string | null;
  address: string | null;
  logo?: string | null;          // small image stored as a data URL
  brand_color?: string | null;   // the business's own colour, like #1D4ED8
  receipt_options?: Record<string, unknown> | null;   // how its receipts look
  note_rules?: NoteRules | null;   // who staff may write notes to
  currency: 'NGN';
  language: 'en' | 'pcm';
}

/** Who staff may write notes to. A manager can always write to the owner. */
export interface NoteRules { staff_owner: boolean; staff_manager: boolean }

export type NoteKind = 'restock' | 'customer' | 'problem' | 'general';

/** A message from staff or a manager. Never edited: what happens next is recorded as NoteEvents. */
export interface Note extends SyncFields {
  body: string;
  kind: NoteKind;
  item_id: Uuid | null;
  customer_id: Uuid | null;
  to_owner: boolean;
  to_manager: boolean;
}

export interface NoteEvent extends SyncFields {
  note_id: Uuid;
  action: 'seen' | 'done' | 'reopen' | 'reply';
  body: string | null;
}

export type OccurrenceKind = 'power' | 'water' | 'equipment' | 'security' | 'customer' | 'other';

/** Something that happened in the shop that is not a sale or an expense: a power cut, a fault, a theft. */
export interface Occurrence extends SyncFields {
  kind: OccurrenceKind;
  note: string | null;
  started_at: IsoTime;
  ended_at: IsoTime | null;        // empty while it is still going on, and for things that happen in a moment
}

/** One stretch of work: when a person clocked in and when they clocked out. Corrections keep the original times. */
export interface Attendance extends SyncFields {
  user_id: Uuid;                   // who worked (not always who typed it in: a manager can add a missed day)
  clock_in_at: IsoTime;
  clock_out_at: IsoTime | null;    // empty while they are still in
  orig_in_at: IsoTime | null;      // the times before the first correction
  orig_out_at: IsoTime | null;
  correction_note: string | null;  // why a manager changed it
  corrected_by: Uuid | null;
}

export type ScheduleKind = 'meeting' | 'delivery' | 'payment' | 'other';

/** Something on the shared calendar. Owner and managers add these; everyone sees them. */
export interface ScheduleItem extends SyncFields {
  title: string;
  details: string | null;
  kind: ScheduleKind;
  starts_at: IsoTime;              // a real moment in time (Lagos time is +01:00)
  remind_before: number[];         // minutes before it starts; 0 means when it starts
  done: boolean;
}

export interface Member extends SyncFields {
  user_id: Uuid;
  role: 'owner' | 'manager' | 'staff';
  permissions?: Record<string, boolean>;
  display_name: string | null;
}

export interface Customer extends SyncFields {
  name: string;
  phone: string | null;
  notes: string | null;
  credit_limit_kobo: Kobo | null;
}

export interface Staff extends SyncFields {
  name: string;
  role: string | null;
  commission_bps: number | null;   // 1000 = 10%
  active: boolean;
}

export interface Item extends SyncFields {
  kind: ItemKind;
  name: string;
  category: string | null;
  base_unit: string;
  sell_price_kobo: Kobo;
  /** Avg cost per base unit (product) or supplies cost per service. null = unknown, P&L shows "estimated". */
  cost_price_kobo: Kobo | null;
  tracks_stock: boolean;
  reorder_level: number | null;
  attrs: Record<string, unknown>;  // template fields (size, colour, serial, warranty...)
}

export interface ItemUnit extends SyncFields {
  item_id: Uuid;
  unit_name: string;
  factor_to_base: number;
  sell_price_kobo: Kobo | null;
}

// ---- append-only ledger rows: never edited, corrected with a reversal ----

export interface Sale extends SyncFields {
  customer_id: Uuid | null;
  total_kobo: Kobo;
  occurred_on: IsoDate;
  reverses_id: Uuid | null;
  note: string | null;
}

export interface SaleLine extends SyncFields {
  sale_id: Uuid;
  item_id: Uuid;
  unit_name: string;
  quantity: number;
  unit_price_kobo: Kobo;
  unit_cost_kobo: Kobo | null;     // cost per SOLD unit, captured at time of sale
  line_total_kobo: Kobo;
  staff_id: Uuid | null;
  commission_kobo: Kobo;
}

export interface Payment extends SyncFields {
  customer_id: Uuid | null;
  sale_id: Uuid | null;            // null = standalone debt payment
  amount_kobo: Kobo;
  method: PaymentMethod;
  occurred_on: IsoDate;
  reverses_id: Uuid | null;
  note: string | null;
}

export interface Purchase extends SyncFields {
  item_id: Uuid;
  supplier: string | null;
  unit_name: string;
  quantity: number;
  unit_cost_kobo: Kobo;
  total_kobo: Kobo;
  occurred_on: IsoDate;
  method: PaymentMethod | 'credit' | null;
  reverses_id: Uuid | null;
}

export type StockReason =
  | 'opening' | 'purchase' | 'sale' | 'return' | 'adjustment' | 'write_off';

export interface StockMovement extends SyncFields {
  item_id: Uuid;
  change_qty: number;              // BASE units; negative = stock out
  reason: StockReason;
  unit_cost_kobo: Kobo | null;
  reference_id: Uuid | null;
  occurred_on: IsoDate;
  note: string | null;
}

export interface Expense extends SyncFields {
  category: string;
  amount_kobo: Kobo;
  occurred_on: IsoDate;
  method: PaymentMethod | null;
  reverses_id: Uuid | null;
  note: string | null;
}

export interface OwnerDrawing extends SyncFields {
  amount_kobo: Kobo;
  occurred_on: IsoDate;
  note: string | null;
}

export interface DebtWriteOff extends SyncFields {
  customer_id: Uuid;
  amount_kobo: Kobo;
  occurred_on: IsoDate;
  reason: string | null;
}

// ---- mutable rows ----

export interface Job extends SyncFields {
  customer_id: Uuid | null;
  sale_id: Uuid | null;
  job_type: JobType;
  status: string;                  // allowed flow comes from the template
  ticket_no: string | null;
  description: string | null;
  details: Record<string, unknown>; // measurements, style notes, items counted
  scheduled_at: IsoTime | null;
  due_on: IsoDate | null;
  collected_at: IsoTime | null;
}

export interface ReminderLog extends SyncFields {
  customer_id: Uuid;
  channel: 'whatsapp';
  message: string | null;
  sent_at: IsoTime;
}

// ---- sync plumbing (local only) ----

export type SyncTable =
  | 'businesses' | 'members' | 'customers' | 'staff' | 'items' | 'item_units'
  | 'sales' | 'sale_lines' | 'payments' | 'jobs' | 'purchases' | 'stock_movements'
  | 'expenses' | 'owner_drawings' | 'debt_write_offs' | 'reminders_log' | 'notes' | 'note_events' | 'schedule_items' | 'occurrences' | 'attendance' | 'policies' | 'policy_changes' | 'shift_types' | 'roster_weeks' | 'roster_entries' | 'cash_counts' | 'stock_counts' | 'supplier_debts' | 'supplier_payments';

/** One pending change waiting to upload. Retried with backoff; never blocks the user. */
export interface OutboxEntry {
  seq?: number;                    // auto-increment, preserves order
  table: SyncTable;
  row_id: Uuid;
  op: 'upsert';                    // deletes are soft (deleted_at), so only upserts travel
  payload: Record<string, unknown>;
  attempts: number;
  last_error: string | null;
  created_at: IsoTime;
}

export interface MetaEntry {
  key: string;                     // e.g. 'device_id', 'cursor:sales'
  value: string;
}

export interface TemplateDef {
  key: string;
  name: string;
  version: number;
  definition: Record<string, unknown>;
}
/** Who a written rule is for. Staff cannot see rules meant for managers. */
export type PolicyAudience = 'all' | 'staff' | 'managers';

/** One written rule of the business. `category` is a known key (see policyTemplates) or a name the owner typed. */
export interface Policy extends SyncFields {
  category: string; title: string; body: string; audience: PolicyAudience; position: number;
}

export type PolicyAction = 'add' | 'edit' | 'remove';
export type PolicyStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';

/** A proposed change to a rule, and what became of it. The owner's own changes are logged here as approved. */
export interface PolicyChange extends SyncFields {
  policy_id: Uuid; action: PolicyAction; status: PolicyStatus;
  category: string; title: string; body: string; audience: PolicyAudience;
  prev_category: string | null; prev_title: string | null; prev_body: string | null; prev_audience: PolicyAudience | null;
  proposed_by: Uuid; decided_by: Uuid | null; decided_at: IsoTime | null; decision_note: string | null;
}

/** A shift a business uses, like "Morning 08:00 to 14:00". An end time at or before the start means it runs past midnight. */
export interface ShiftType extends SyncFields { name: string; start_time: string; end_time: string; position: number }

export type RosterKind = 'shift' | 'off' | 'leave';

/** One person on one day: working a shift, off, or on leave. The shift's name and times are copied in. */
export interface RosterEntry extends SyncFields {
  user_id: Uuid; work_date: IsoDate; kind: RosterKind;
  type_name: string | null; start_time: string | null; end_time: string | null; note: string | null;
  updated_by: Uuid | null;       // who last changed it after it went live; empty when the week was published
}

/** A week of the roster, starting on Monday. Staff see its entries only once it is published. */
export interface RosterWeek extends SyncFields { week_start: IsoDate; published_at: IsoTime | null; published_by: Uuid | null }

/** One count of the cash drawer at the end of a day. Kept as a record: never edited, count again to correct. */
export interface CashCount extends SyncFields {
  count_date: IsoDate;
  opening_kobo: Kobo; taken_kobo: Kobo; counted_kobo: Kobo;
  cash_in_kobo: Kobo; cash_out_kobo: Kobo;     // what the day's records said, as they were when counted
  expected_kobo: Kobo;                         // opening + cash in - cash out - taken
  gap_kobo: Kobo;                              // counted - expected: below zero is missing, above is extra
  note: string | null;
  counted_by: Uuid;
}

/** One item in a stock count: what BizBook said was on hand when it was counted, and what was really there. */
export interface StockCountLine {
  item_id: Uuid; name: string; unit: string;
  system_qty: number; counted_qty: number;
  cost_kobo: Kobo;               // what one unit cost, frozen so the value of a gap never changes
}

export type StockCountStatus = 'pending' | 'applied' | 'dismissed';

/** A stock count. `pending` waits for the owner or a manager; `applied` has adjusted the stock; `dismissed` only keeps the record. */
export interface StockCount extends SyncFields {
  count_date: IsoDate; counted_by: Uuid; status: StockCountStatus;
  lines: StockCountLine[];
  counted_items: number; differ_items: number;
  loss_kobo: Kobo; extra_kobo: Kobo;       // value of what was missing and of what was extra
  note: string | null;
  reviewed_by: Uuid | null; reviewed_at: IsoTime | null;
}

/** Money the business owes a supplier. Never edited: a mistake is cancelled by an opposite row (negative amount, reverses_id). */
export interface SupplierDebt extends SyncFields {
  supplier: string;
  description: string | null;
  amount_kobo: Kobo;
  occurred_on: IsoDate;
  due_on: IsoDate | null;
  reverses_id: Uuid | null;
}

/** Money paid towards a supplier debt. A mistake is cancelled by an opposite row. */
export interface SupplierPayment extends SyncFields {
  debt_id: Uuid;
  amount_kobo: Kobo;
  method: PaymentMethod | null;
  occurred_on: IsoDate;
  reverses_id: Uuid | null;
  note: string | null;
}
