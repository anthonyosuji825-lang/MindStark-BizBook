import { templateKey } from './businessTypes';
import { vocabFor, type Vocab } from './vocabulary';
import type { PolicyAudience } from '../db/types';

/**
 * The headings a business's rules are filed under. The same few ideas apply to every business, but the words follow
 * the business: a laundry has orders and pickups, a salon has services and appointments, a shop has sales and stock.
 * Rules store the key, so a heading can be reworded later without losing any rule.
 */
export interface CategoryInfo { key: string; label: string; hint: string }

const WORDS = (v: Vocab) => ({
  pricing: v.group === 'shop' ? 'Sales and pricing' : v.group === 'orders' ? 'Orders and pricing' : 'Services and pricing',
  customers: v.group === 'services' ? 'Dealing with clients' : 'Dealing with customers',
});

/** Every key the app knows, with its words in this business's vocabulary. */
export function allCategories(type: string): CategoryInfo[] {
  const v = vocabFor(type);
  const w = WORDS(v);
  return [
    { key: 'pricing', label: w.pricing, hint: 'Prices, discounts, cancellations and refunds.' },
    { key: 'credit', label: 'Credit and debts', hint: `Who may buy on credit, limits, and following up.` },
    { key: 'cash', label: 'Cash handling', hint: 'Who holds the money, and the end-of-day count.' },
    { key: 'stock', label: 'Stock and restocking', hint: 'Buying stock, counting it, and damaged or lost goods.' },
    { key: 'pickups', label: 'Pickups and collection', hint: 'Collecting finished orders, deposits, and uncollected items.' },
    { key: 'bookings', label: 'Appointments and bookings', hint: 'Booking, waiting, lateness and no-shows.' },
    { key: 'customers', label: w.customers, hint: 'Complaints, returns and how people are treated.' },
    { key: 'staff', label: 'Staff conduct and hours', hint: 'Clocking in, breaks, phones, dress and behaviour.' },
    { key: 'safety', label: 'Safety and security', hint: 'Power cuts, theft, opening and locking up.' },
    { key: 'other', label: 'Other', hint: 'Anything that does not fit above.' },
  ];
}

/** The headings that fit this business type, in order. Others can still be reached by typing a new heading. */
export function categoriesFor(type: string): CategoryInfo[] {
  const group = vocabFor(type).group;
  const skip = group === 'shop' ? ['pickups', 'bookings'] : group === 'orders' ? ['stock', 'bookings'] : ['stock', 'pickups'];
  return allCategories(type).filter((c) => !skip.includes(c.key));
}

/** The words for a heading. A key that is not known is a heading the owner typed, so it is shown as typed. */
export function categoryLabel(type: string, key: string): string {
  return allCategories(type).find((c) => c.key === key)?.label ?? key;
}

export interface StarterRule { category: string; title: string; body: string; audience: PolicyAudience }
const R = (category: string, title: string, body: string, audience: PolicyAudience = 'all'): StarterRule => ({ category, title, body, audience });

/** Rules every business can use, in its own words. */
function common(v: Vocab): StarterRule[] {
  const sale = v.group === 'shop' ? 'sale' : v.group === 'orders' ? 'order' : 'service';
  return [
    R('pricing', 'Sell at the listed price', `Every ${sale} is recorded at the price in BizBook. No discount unless the owner or a manager agrees to it.`),
    R('pricing', 'Mistakes are cancelled, not hidden', `If a ${sale} was recorded wrongly, ask the owner or a manager to cancel it. Never leave a wrong entry or delete it.`),
    R('credit', 'Credit only for known people', 'Only give credit to someone the owner or a manager knows and has approved. Record the debt in BizBook on the day.'),
    R('cash', 'Count the cash before you close', 'At the end of the day, count the cash and record it in BizBook. Report any difference to the owner the same day.'),
    R('cash', 'Keep money safe', 'Do not leave cash lying around. Put it in the till or the safe, and do not lend from it.'),
    R('staff', 'Clock in and out', 'Clock in when you arrive and clock out when you leave. If you forget, tell the owner or a manager the same day.'),
    R('staff', 'Phones during work', 'Keep personal phone use short and away from customers.', 'staff'),
    R('safety', 'Power cut', 'When the power goes, record it under Occurrences. Switch off sensitive equipment before restarting the generator.'),
    R('safety', 'Report theft or trouble', 'Tell the owner or a manager straight away, and record what happened under Occurrences.'),
    R('customers', 'Be polite, even when it is hard', 'Greet people, listen to complaints and stay calm. Call a manager if you cannot settle it.'),
  ];
}

const TYPE_RULES: Record<string, StarterRule[]> = {
  provision_store: [
    R('stock', 'Check expiry dates', 'Check dates when stocking the shelves. Sell the oldest first and take out anything expired.'),
    R('stock', 'Record damaged or lost stock', 'Record it under Lost stock the same day, with the reason. Never just remove it from the shelf.'),
    R('pricing', 'Price changes', 'Only the owner or a manager changes a price. Tell staff when a price changes.', 'all'),
  ],
  electrical_appliances: [
    R('pricing', 'Warranty and returns', 'Say clearly what warranty an item has before the sale. Faulty goods are only taken back with the receipt.'),
    R('stock', 'Test before you sell', 'Test appliances in front of the customer before they pay.'),
    R('stock', 'Stock counts', 'Count high-value items at least once a week and report any difference.'),
  ],
  phone_accessories: [
    R('pricing', 'Returns on accessories', 'Accessories are only returned if unopened and with the receipt. Say this to the customer before the sale.'),
    R('stock', 'Test chargers and cables', 'Check that a charger or cable works before it leaves the shop.'),
    R('stock', 'Count small items', 'Small items go missing easily. Count them every week.'),
  ],
  boutique: [
    R('pricing', 'Exchanges', 'Items may be exchanged with the receipt, if unworn and with the tags on. Say this before the sale.'),
    R('stock', 'Handle clothes carefully', 'Fold and hang items after fitting. Report any damage the same day.'),
    R('customers', 'Fitting rooms', 'Keep an eye on the fitting room and count items going in and coming out.'),
  ],
  laundry: [
    R('pickups', 'Tag every item', 'Tag and count items when they are brought in, and write the count on the order.'),
    R('pickups', 'Collection only with the ticket', 'Give items out only to the person with the ticket or the owner of the order.'),
    R('pickups', 'Uncollected items', 'Tell the customer after two weeks. After that, the owner decides what happens to items nobody has collected.'),
    R('pickups', 'Damage and loss', 'Report damage or a missing item to the owner at once. Do not promise compensation yourself.'),
    R('pricing', 'Deposit for large orders', 'Collect a deposit on large orders and record it on the order.'),
  ],
  tailor: [
    R('pickups', 'Measurements', 'Write down measurements clearly and read them back to the customer before cutting.'),
    R('pickups', 'Deposit and balance', 'Collect a deposit before cutting. The balance is paid when the customer collects.'),
    R('pickups', 'Delivery dates', 'Give a date you can keep. If it will be late, call the customer before the date.'),
    R('pickups', 'Uncollected clothes', 'Tell the customer after two weeks. After that, the owner decides what happens.'),
  ],
  barbing_salon: [
    R('bookings', 'Take people in turn', 'Serve people in the sequence they arrive, unless someone has booked.'),
    R('bookings', 'Booked clients', 'Hold a booked slot for 15 minutes. After that the next person is served.'),
    R('safety', 'Clean tools between clients', 'Clean clippers and combs after every client.'),
    R('staff', 'Tidy workstation', 'Keep your station clean and sweep up after each client.', 'staff'),
  ],
  hair_salon: [
    R('bookings', 'Deposit for long styles', 'Collect a deposit for long or expensive styles at booking, and record it.'),
    R('bookings', 'Late arrivals', 'Late clients wait for the next free slot. Do not push other clients back.'),
    R('bookings', 'Cancelled bookings', 'Tell the owner or a manager if a client cancels at the last minute so the slot is recorded.'),
    R('safety', 'Hygiene', 'Wash hands and clean tools between clients.'),
  ],
  other: [],
};

/** The starter rules for a business: the common ones in its words, then the ones for its own kind of business. */
export function startersFor(type: string): StarterRule[] {
  const all = [...common(vocabFor(type)), ...(TYPE_RULES[templateKey(type)] ?? [])];
  const allowed = new Set(categoriesFor(type).map((c) => c.key));
  return all.filter((r) => allowed.has(r.category));
}

export const AUDIENCE_LABEL: Record<PolicyAudience, string> = { all: 'Everyone', staff: 'Staff only', managers: 'Managers only' };
