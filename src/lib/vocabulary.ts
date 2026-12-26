import { createContext, createElement, useContext, type ReactNode } from 'react';
import { templateKey } from './businessTypes';

/**
 * The words the app uses, tuned to the kind of business. A laundry takes orders for services; a
 * barber serves clients; a shop sells goods. The same screens, in words that sound like the owner's day.
 */
/** The words for work a customer leaves and comes back for. */
export interface JobWords {
  title: string;                                  // the screen and shortcut: 'Pickups'
  newJob: string;                                 // 'New drop-off'
  saveJob: string;
  date: string;                                   // 'Pickup date'
  notes: string;
  status: { received: string; ready: string; collected: string };
  empty: { received: string; ready: string; collected: string };
  late: (n: number) => string;                    // '2 pickups are past the pickup date'
  readyMessage: (name: string, shop: string) => string;
  lateMessage: (name: string, shop: string) => string;
}

const GENERIC_JOB: JobWords = {
  title: 'Jobs', newJob: 'New job', saveJob: 'Save job', date: 'Pickup date', notes: 'Notes (colour, measurements, marks)',
  status: { received: 'Received', ready: 'Ready', collected: 'Collected' },
  empty: { received: 'No jobs waiting. Tap New job when someone drops work off.', ready: 'Nothing is ready for pickup yet.', collected: 'Nothing collected yet.' },
  late: (n) => `${n} ${n === 1 ? 'job is' : 'jobs are'} past the pickup date`,
  readyMessage: (name, shop) => `Hello ${name}, your order at ${shop} is ready for collection. Thank you.`,
  lateMessage: (name, shop) => `Hello ${name}, a friendly reminder that your order at ${shop} is ready and waiting for you. Please come for it when you can. Thank you.`,
};

const PICKUP_JOB: JobWords = {
  ...GENERIC_JOB, title: 'Pickups', newJob: 'New drop-off', saveJob: 'Save drop-off', date: 'Pickup date',
  status: { received: 'Dropped off', ready: 'Ready', collected: 'Collected' },
  empty: { received: 'Nothing waiting. Tap New drop-off when someone leaves clothes with you.', ready: 'Nothing is ready for pickup yet.', collected: 'Nothing collected yet.' },
  late: (n) => `${n} ${n === 1 ? 'pickup is' : 'pickups are'} past the pickup date`,
};

const BOOKING_JOB: JobWords = {
  ...GENERIC_JOB, title: 'Bookings', newJob: 'New booking', saveJob: 'Save booking', date: 'Booking date', notes: 'Notes (style, colour, anything to remember)',
  status: { received: 'Booked', ready: 'Waiting', collected: 'Done' },
  empty: { received: 'No bookings waiting. Tap New booking when a client books a time.', ready: 'Nobody is waiting right now.', collected: 'Nothing done yet.' },
  late: (n) => `${n} ${n === 1 ? 'booking is' : 'bookings are'} past its date`,
  readyMessage: (name, shop) => `Hello ${name}, we are ready for you at ${shop}. Thank you.`,
  lateMessage: (name, shop) => `Hello ${name}, we have you booked at ${shop} and have not seen you yet. Let us know when you are coming. Thank you.`,
};

export function jobWordsFor(businessType: string | null | undefined): JobWords {
  const t = templateKey(businessType ?? '');
  if (t === 'laundry' || t === 'tailor') return PICKUP_JOB;
  if (t === 'hair_salon') return BOOKING_JOB;
  return GENERIC_JOB;
}

export interface Vocab {
  group: 'shop' | 'orders' | 'services';
  newSale: string;        // the big button and the screen title
  saveSale: string;
  sales: string;          // 'Sales', 'Orders', 'Services'
  history: string;        // 'Sales history'
  sold: string;           // 'Sold today'
  totalSales: string;     // 'Total Sales'
  recent: string;         // 'Recent sales'
  none: string;           // 'No sales yet'
  items: string;          // 'Items', 'Services'
  itemsAndStock: string;  // the screen name
  manage: string;         // the dashboard shortcut
  addItem: string;
  customers: string;
  customer: string;
  sellGroup: string;      // heading in the side menu
  stockTabs: boolean;     // show Restock and Lost stock by default
  job: JobWords;
}

type Base = Omit<Vocab, 'job'>;

const SHOP: Base = {
  group: 'shop', newSale: 'New sale', saveSale: 'Save sale', sales: 'Sales', history: 'Sales history', sold: 'Sold today', totalSales: 'Total Sales',
  recent: 'Recent sales', none: 'No sales yet', items: 'Items', itemsAndStock: 'Items and stock', manage: 'Manage stock',
  addItem: 'Add item', customers: 'Customers', customer: 'Customer', sellGroup: 'Sell and stock', stockTabs: true,
};

const ORDERS: Base = {
  group: 'orders', newSale: 'New order', saveSale: 'Save order', sales: 'Orders', history: 'Order history', sold: 'Earned today', totalSales: 'Total Earned',
  recent: 'Recent orders', none: 'No orders yet', items: 'Services', itemsAndStock: 'Services', manage: 'Manage services',
  addItem: 'Add service', customers: 'Customers', customer: 'Customer', sellGroup: 'Orders and services', stockTabs: false,
};

const SERVICES: Base = {
  group: 'services', newSale: 'New service', saveSale: 'Save', sales: 'Services', history: 'Service history', sold: 'Earned today', totalSales: 'Total Earned',
  recent: 'Recent services', none: 'No services yet', items: 'Services', itemsAndStock: 'Services', manage: 'Manage services',
  addItem: 'Add service', customers: 'Clients', customer: 'Client', sellGroup: 'Services and clients', stockTabs: false,
};

export function vocabFor(businessType: string | null | undefined): Vocab {
  const t = templateKey(businessType ?? '');
  const base = t === 'laundry' || t === 'tailor' ? ORDERS : t === 'barbing_salon' || t === 'hair_salon' ? SERVICES : SHOP;
  return { ...base, job: jobWordsFor(businessType) };
}

const Ctx = createContext<Vocab & { businessId: string; businessType: string }>({ ...SHOP, job: GENERIC_JOB, businessId: '', businessType: '' });

export function VocabProvider({ businessType, businessId, children }: { businessType: string; businessId: string; children: ReactNode }) {
  return createElement(Ctx.Provider, { value: { ...vocabFor(businessType), businessId, businessType } }, children);
}

export const useVocab = () => useContext(Ctx);
