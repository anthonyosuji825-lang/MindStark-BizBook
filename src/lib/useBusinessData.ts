import { useEffect, useState, type DependencyList } from 'react';
import { liveQuery } from 'dexie';
import { db } from '../db/db';
import { stockOnHand } from '../db/actions';
import type { Customer, Item, Kobo, Uuid } from '../db/types';

/** Runs a local-database query and re-runs it whenever the data it read changes. */
export function useLive<T>(query: () => Promise<T>, initial: T, deps: DependencyList): T {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: setValue,
      error: (e) => console.error(e),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

/** Items that were archived. They are kept so past sales still make sense, and can be restored. */
export function useArchivedItems(businessId: Uuid): Item[] {
  return useLive(
    async () =>
      (await db.items.where('business_id').equals(businessId).toArray())
        .filter((i) => !!i.deleted_at)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [] as Item[],
    [businessId],
  );
}

export function useItems(businessId: Uuid): Item[] {
  return useLive(
    async () =>
      (await db.items.where('business_id').equals(businessId).toArray())
        .filter((i) => !i.deleted_at)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [] as Item[],
    [businessId],
  );
}

export function useStock(businessId: Uuid): Map<Uuid, number> {
  return useLive(() => stockOnHand(businessId), new Map<Uuid, number>(), [businessId]);
}

export function useCustomers(businessId: Uuid): Customer[] {
  return useLive(
    async () =>
      (await db.customers.where('business_id').equals(businessId).toArray())
        .filter((c) => !c.deleted_at)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [] as Customer[],
    [businessId],
  );
}

/** 150000 kobo -> "1500", for putting a price into a text box. */
export function koboToInput(kobo: Kobo): string {
  return String(kobo / 100);
}