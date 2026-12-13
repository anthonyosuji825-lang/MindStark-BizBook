import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { db } from './db/db';
import { requestSync, subscribeSyncStatus } from './db/sync';
import type { Business } from './db/types';
import AuthScreen from './screens/AuthScreen';
import DebtsScreen from './screens/DebtsScreen';
import ExpensesScreen from './screens/ExpensesScreen';
import HomeScreen from './screens/HomeScreen';
import ItemsScreen from './screens/ItemsScreen';
import OnboardingScreen from './screens/OnboardingScreen';
import ProfitScreen from './screens/ProfitScreen';
import SaleScreen from './screens/SaleScreen';

type View = 'home' | 'sell' | 'items' | 'debts' | 'expenses' | 'profit';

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

function SignedIn({ session }: { session: Session }) {
  const userId = session.user.id;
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
  if (view === 'sell') return <SaleScreen businessId={business.id} onDone={home} />;
  if (view === 'items') return <ItemsScreen businessId={business.id} onBack={home} />;
  if (view === 'debts') {
    return <DebtsScreen businessId={business.id} businessName={business.name} onBack={home} />;
  }
  if (view === 'expenses') {
    return <ExpensesScreen businessId={business.id} businessType={business.business_type} onBack={home} />;
  }
  if (view === 'profit') return <ProfitScreen businessId={business.id} onBack={home} />;
  return (
    <HomeScreen
      business={business}
      email={session.user.email ?? ''}
      onSell={() => setView('sell')}
      onItems={() => setView('items')}
      onDebts={() => setView('debts')}
      onExpenses={() => setView('expenses')}
      onProfit={() => setView('profit')}
    />
  );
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