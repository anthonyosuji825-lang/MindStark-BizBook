import { createContext, createElement, useContext, type ReactNode } from 'react';
import { templateKey } from './businessTypes';

/**
 * The words the app uses, tuned to the kind of business. A laundry takes orders for services; a
 * barber serves clients; a shop sells goods. The same screens, in words that sound like the owner's day.
 */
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
}

const SHOP: Vocab = {
  group: 'shop', newSale: 'New sale', saveSale: 'Save sale', sales: 'Sales', history: 'Sales history', sold: 'Sold today', totalSales: 'Total Sales',
  recent: 'Recent sales', none: 'No sales yet', items: 'Items', itemsAndStock: 'Items and stock', manage: 'Manage stock',
  addItem: 'Add item', customers: 'Customers', customer: 'Customer', sellGroup: 'Sell and stock', stockTabs: true,
};

const ORDERS: Vocab = {
  group: 'orders', newSale: 'New order', saveSale: 'Save order', sales: 'Orders', history: 'Order history', sold: 'Earned today', totalSales: 'Total Earned',
  recent: 'Recent orders', none: 'No orders yet', items: 'Services', itemsAndStock: 'Services', manage: 'Manage services',
  addItem: 'Add service', customers: 'Customers', customer: 'Customer', sellGroup: 'Orders and services', stockTabs: false,
};

const SERVICES: Vocab = {
  group: 'services', newSale: 'New service', saveSale: 'Save', sales: 'Services', history: 'Service history', sold: 'Earned today', totalSales: 'Total Earned',
  recent: 'Recent services', none: 'No services yet', items: 'Services', itemsAndStock: 'Services', manage: 'Manage services',
  addItem: 'Add service', customers: 'Clients', customer: 'Client', sellGroup: 'Services and clients', stockTabs: false,
};

export function vocabFor(businessType: string | null | undefined): Vocab {
  const t = templateKey(businessType ?? '');
  if (t === 'laundry' || t === 'tailor') return ORDERS;
  if (t === 'barbing_salon' || t === 'hair_salon') return SERVICES;
  return SHOP;
}

const Ctx = createContext<Vocab & { businessId: string }>({ ...SHOP, businessId: '' });

export function VocabProvider({ businessType, businessId, children }: { businessType: string; businessId: string; children: ReactNode }) {
  return createElement(Ctx.Provider, { value: { ...vocabFor(businessType), businessId } }, children);
}

export const useVocab = () => useContext(Ctx);
