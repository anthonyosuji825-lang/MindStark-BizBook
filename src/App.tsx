import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { liveQuery } from 'dexie';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { db } from './db/db';
import { hasPin } from './db/pin';
import { requestSync, subscribeSyncStatus } from './db/sync';
import type { Business } from './db/types';
import { signOutAndClearPin } from './lib/session';
import { useAutoLock } from './lib/useAutoLock';
import AuthScreen from './screens/AuthScreen';
import DebtsScreen from './screens/DebtsScreen';
import ExpensesScreen from './screens/ExpensesScreen';
import HomeScreen from './screens/HomeScreen';
import ItemsScreen from './screens/ItemsScreen';
import LockScreen from './screens/LockScreen';
import LostStockScreen from './screens/LostStockScreen';
import OnboardingScreen from './screens/OnboardingScreen';
import ProfitScreen from './screens/ProfitScreen';
import RestockScreen from './screens/RestockScreen';
import SaleScreen from './screens/SaleScreen';
import SettingsScreen from './screens/SettingsScreen';
import SummaryScreen from './screens/SummaryScreen';

type View =
  | 'home' | 'sell' | 'items' | 'restock' | 'lost'
  | 'debts' | 'expenses' | 'profit' | 'summary' | 'settings';

function Splash({ text }: { text: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6 text-xl text-gray-600">
      {text}
    </main>
  );
}

/** The business this signed-in person belongs to, read from the phone's own database. */
function useBusiness(userId: string): Business | null | undefined {
  const [business, setBusiness] = useState<Business | null | undefined>(undefined);
  useEffect(() => {
    const sub = liveQuery(async () => {
      const member = await db.members.where('user_id').equals(userId).first();
      if (!member) return null;
      return (await db.businesses.get(member.business_id)) ?? null;
    }).subscribe({ next: setBusiness, error: (e) => console.error(e) });
    return () => sub.unsubscribe();
  }, [userId]);
  return business;
}

/**
 * Locks the app with a PIN (if one is set) when it opens, after 2 idle minutes, or after
 * the app was away for a minute. The screens stay mounted underneath, so a half-finished
 * sale is not lost when the lock appears.
 */
function PinGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    void hasPin().then((has) => {
      setLocked(has);
      setReady(true);
    });
  }, []);

  const lockIfPinSet = useCallback(() => {
    void hasPin().then((has) => {
      if (has) setLocked(true);
    });
  }, []);
  useAutoLock(ready && !locked, lockIfPinSet);

  if (!ready) return <Splash text="Opening your books…" />;
  return (
    <>
      {children}
      {locked && <LockScreen onUnlock={() => setLocked(false)} onSignOut={signOutAndClearPin} />}
    </>
  );
}

function SignedIn({ session }: { session: Session }) {
  const userId = session.user.id;
  const email = session.user.email ?? '';
  const business = useBusiness(userId);
  const [firstSyncDone, setFirstSyncDone] = useState(false);
  const [view, setView] = useState<View>('home');

  // A returning person on a new phone has no local business yet. Give the first sync a
  // chance to bring it down before we show the "set up your shop" screen.
  useEffect(() => {
    requestSync(0);
    return subscribeSyncStatus((s) => {
      if (s.lastSyncAt || s.phase === 'offline' || s.phase === 'error') setFirstSyncDone(true);
    });
  }, [userId]);

  if (business === undefined || (!business && !firstSyncDone)) {
    return <Splash text="Opening your books…" />;
  }
  if (!business) return <OnboardingScreen userId={userId} />;

  const home = () => setView('home');
  let screen: ReactNode;
  if (view === 'sell') {
    screen = <SaleScreen businessId={business.id} onDone={home} />;
  } else if (view === 'items') {
    screen = (
      <ItemsScreen
        businessId={business.id}
        onBack={home}
        onRestock={() => setView('restock')}
        onLost={() => setView('lost')}
      />
    );
  } else if (view === 'restock') {
    screen = <RestockScreen businessId={business.id} onBack={() => setView('items')} />;
  } else if (view === 'lost') {
    screen = <LostStockScreen businessId={business.id} onBack={() => setView('items')} />;
  } else if (view === 'debts') {
    screen = <DebtsScreen businessId={business.id} businessName={business.name} onBack={home} />;
  } else if (view === 'expenses') {
    screen = <ExpensesScreen businessId={business.id} businessType={business.business_type} onBack={home} />;
  } else if (view === 'profit') {
    screen = <ProfitScreen businessId={business.id} onBack={home} />;
  } else if (view === 'summary') {
    screen = <SummaryScreen businessId={business.id} businessName={business.name} onBack={home} />;
  } else if (view === 'settings') {
    screen = <SettingsScreen business={business} email={email} onBack={home} />;
  } else {
    screen = (
      <HomeScreen
        business={business}
        email={email}
        onSell={() => setView('sell')}
        onItems={() => setView('items')}
        onDebts={() => setView('debts')}
        onExpenses={() => setView('expenses')}
        onProfit={() => setView('profit')}
        onSummary={() => setView('summary')}
        onSettings={() => setView('settings')}
      />
    );
  }
  return <PinGate>{screen}</PinGate>;
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <Splash text="Opening BizBook…" />;
  if (!session) return <AuthScreen />;
  return <SignedIn session={session} />;
}