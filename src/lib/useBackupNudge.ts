import { db } from '../db/db';
import { ago, isStale, lastBackupAt } from '../db/backup';
import { useLive } from './useBusinessData';

/** A short sentence for the dashboard when the owner should save a backup, otherwise null. */
export function useBackupNudge(businessId: string, enabled: boolean): string | null {
  return useLive<string | null>(async () => {
    if (!enabled) return null;
    const last = await lastBackupAt(businessId);
    const sales = await db.sales.where('business_id').equals(businessId).count();
    if (last ? isStale(last) && sales > 0 : sales >= 5) return last ? `Last backup was ${ago(last)}` : 'You have not saved one yet';
    return null;
  }, null, [businessId, enabled]);
}
