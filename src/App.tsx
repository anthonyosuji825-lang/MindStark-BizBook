import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { liveQuery } from 'dexie';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { db, purgeBusiness, todayLagos } from './db/db';
import { hasPin } from './db/pin';
import { hasNotes, rulesOf, unseenCount } from './db/notes';
import { comingUp, dueReminders, reminderMessage, scheduleItems, whenText } from './db/schedule';
import { showLocal } from './lib/push';
import { useLive } from './lib/useBusinessData';
import { requestSync, subscribeSyncStatus } from './db/sync';
import type { Business, Member } from './db/types';
import { BottomNav, SideNav, type View } from './components/Nav';
import JobsScreen from './screens/JobsScreen';
import { VocabProvider } from './lib/vocabulary';
import StockTabs from './components/StockTabs';
import AlertsScreen from './screens/AlertsScreen';
import ScheduleScreen from './screens/ScheduleScreen';
import { openShift } from './db/attendance';
import AttendanceScreen from './screens/AttendanceScreen';
import PolicyScreen from './screens/PolicyScreen';
import RosterScreen from './screens/RosterScreen';
import { shiftToday } from './db/roster';
import { pendingChanges } from './db/policy';
import NotesScreen from './screens/NotesScreen';
import SaleArchiveScreen from './screens/SaleArchiveScreen';
import SalesHistoryScreen from './screens/SalesHistoryScreen';
import CustomersScreen from './screens/CustomersScreen';
import TeamScreen from './screens/TeamScreen';
import { allowed, VIEW_PERM, type Perm } from './lib/permissions';
import BusinessScreen from './screens/BusinessScreen';
import ProfileScreen from './screens/ProfileScreen';
import { signOutAndClearPin } from './lib/session';
import AppStatus from './components/AppStatus';
import { storedSession } from './lib/offlineSession';
import { keepStorage } from './lib/storage';
import { getPref } from './lib/prefs';
import { useAutoLock } from './lib/useAutoLock';
import AppLoader from './components/AppLoader';
import AuthScreen, { ResetPasswordScreen } from './screens/AuthScreen';
import DebtsScreen from './screens/DebtsScreen';
import SupplierDebtsScreen from './screens/SupplierDebtsScreen';
import OwingTabs from './components/OwingTabs';
import ExpensesScreen from './screens/ExpensesScreen';
import HomeScreen from './screens/HomeScreen';
import ItemsScreen from './screens/ItemsScreen';
import LockScreen from './screens/LockScreen';
import LostStockScreen from './screens/LostStockScreen';
import StockCountScreen from './screens/StockCountScreen';
import OnboardingScreen from './screens/OnboardingScreen';
import ProfitScreen from './screens/ProfitScreen';
import RestockScreen from './screens/RestockScreen';
import SaleScreen from './screens/SaleScreen';
import HelpScreen from './screens/HelpScreen';
import CustomizeScreen from './screens/CustomizeScreen';
import SettingsScreen from './screens/SettingsScreen';
import SummaryScreen from './screens/SummaryScreen';
import SummaryHistoryScreen from './screens/SummaryHistoryScreen';

function Splash({ text }: { text: string }) {
  return <AppLoader text={text} />;
}

/** All businesses this person belongs to, and the one they picked last. */
function useBusinesses(userId: string) {
  const [data, setData] = useState<{ list: Business[]; members: Member[]; removed: string[]; activeId?: string }>();
  useEffect(() => {
    const sub = liveQuery(async () => {
      const mine = await db.members.where('user_id').equals(userId).toArray();
      const members = mine.filter((m) => !m.deleted_at);
      const removed = mine.filter((m) => m.deleted_at).map((m) => m.business_id);
      const found = await db.businesses.bulkGet(members.map((m) => m.business_id));
      const list = found.filter((b): b is Business => !!b && !b.deleted_at)
        .sort((x, y) => x.created_at.localeCompare(y.created_at));
      const activeId = (await db.meta.get(`active_business:${userId}`))?.value;
      return { list, members, removed, activeId };
    }).subscribe({ next: setData, error: (e) => console.error(e) });
    return () => sub.unsubscribe();
  }, [userId]);
  return data;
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
  useAutoLock(ready && !locked, lockIfPinSet, Number(getPref('lockMinutes', '2')) * 60_000);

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
  const data = useBusinesses(userId);
  const business = data && (data.list.find((b) => b.id === data.activeId) ?? data.list[0] ?? null);
  const myMember = data && business ? data.members.find((m) => m.business_id === business.id) : undefined;
  const notesWaiting = useLive(() => (business && myMember ? unseenCount(business.id, myMember) : Promise.resolve(0)), 0, [business?.id, myMember?.role, myMember?.user_id]);
  const clockedIn = useLive(async () => (business && myMember ? !!(await openShift(business.id, myMember.user_id)) : false), false, [business?.id, myMember?.user_id]);
  const policyWaiting = useLive(async () => (business && myMember && (myMember.role === 'owner' || allowed(myMember, 'policy')) ? (await pendingChanges(business.id)).filter((c) => myMember.role === 'owner' || c.proposed_by === myMember.user_id).length : 0), 0, [business?.id, myMember?.role, myMember?.user_id]);
  const myShiftToday = useLive(() => (business && myMember ? shiftToday(business.id, myMember.user_id, todayLagos()) : Promise.resolve(null)), null as string | null, [business?.id, myMember?.user_id]);
  const scheduleSoon = useLive(async () => (business ? comingUp(await scheduleItems(business.id)).map((i) => ({ id: i.id, title: i.title, when: whenText(i.starts_at) })) : []),
    [] as { id: string; title: string; when: string }[], [business?.id]);
  // While the app is open, show each reminder when its time comes. Closed-app alerts come from the server.
  const scheduleBusinessId = business?.id;
  useEffect(() => {
    if (!scheduleBusinessId) return;
    const tick = async () => {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      for (const d of dueReminders(await scheduleItems(scheduleBusinessId))) {
        if (await db.meta.get(d.key)) continue;
        await db.meta.put({ key: d.key, value: new Date().toISOString() });
        const m = reminderMessage(d.item, d.minutes);
        await showLocal(m.title, m.body, `sched-${d.item.id}-${d.minutes}`);
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 30_000);
    return () => window.clearInterval(timer);
  }, [scheduleBusinessId]);
  const [firstSyncDone, setFirstSyncDone] = useState(false);
  const [claimed, setClaimed] = useState(false);
  const [joining, setJoining] = useState(false);
  // Alert taps and home-screen shortcuts open /?go=<screen>. The permission check below still applies to each one.
  const [view, setView] = useState<View>(() => {
    const go = new URLSearchParams(window.location.search).get('go');
    if (go) window.history.replaceState(null, '', window.location.pathname);
    return go === 'sell' || go === 'schedule' || go === 'attendance' || go === 'policy' || go === 'roster' || go === 'stockcount' || go === 'suppliers' || go === 'debts' || go === 'notes' || go === 'salearchive' || go === 'summary' || go === 'restock' ? go : 'home';
  });
  // Every screen opens at its top, not wherever the last one was scrolled to.
  useEffect(() => { window.scrollTo(0, 0); }, [view]);

  useEffect(() => { void keepStorage(); }, []);

  // A returning person on a new phone has no local business yet. Give the first sync a
  // chance to bring it down before we show the "set up your shop" screen.
  useEffect(() => {
    requestSync(0);
    return subscribeSyncStatus((s) => {
      if (s.lastSyncAt || s.phase === 'offline' || s.phase === 'error') setFirstSyncDone(true);
    });
  }, [userId]);

  // If a business added this person by email, join it now, then download it in full.
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const { data: n } = await supabase.rpc('claim_pending');
        if (live && typeof n === 'number' && n > 0) {
          setJoining(true);
          await db.meta.filter((m) => String(m.key).startsWith('cursor:')).delete();
          requestSync(0);
          setTimeout(() => live && setJoining(false), 15000);
        }
      } catch {
        // Offline, or the database script has not been run: carry on as usual.
      } finally {
        if (live) setClaimed(true);
      }
    })();
    return () => { live = false; };
  }, [userId]);

  // A person who was removed keeps nothing of that business on this phone.
  const removedKey = data?.removed.join(',') ?? '';
  useEffect(() => {
    for (const id of removedKey ? removedKey.split(',') : []) void purgeBusiness(id);
  }, [removedKey]);

  if (business === undefined || (!business && (!firstSyncDone || !claimed || joining))) {
    return <Splash text="Opening your books…" />;
  }
  if (!business) return <OnboardingScreen userId={userId} />;

  const home = () => setView('home');
  const member = data!.members.find((m) => m.business_id === business.id)!;
  const can = (p: Perm) => allowed(member, p);
  const notesOn = hasNotes(member.role, rulesOf(business));
  const shown: View = VIEW_PERM[view] && !can(VIEW_PERM[view]) ? 'home' : view;
  let screen: ReactNode;
  if (shown === 'sell') {
    screen = <SaleScreen canAddItems={can('catalog')} canOverrideLimit={can('debts')} businessId={business.id} onDone={home} />;
  } else if (shown === 'history') {
    screen = <SalesHistoryScreen businessId={business.id} canCancel={can('cancel')} canExport={can('reports')} onBack={home} />;
  } else if (shown === 'customers') {
    screen = <CustomersScreen businessId={business.id} businessName={business.name} canManage={can('debts')} onBack={home} />;
  } else if (shown === 'team') {
    screen = <TeamScreen business={business} me={member} onBack={home} />;
  } else if (view === 'jobs') {
    screen = <JobsScreen business={business} canOverrideLimit={can('debts')} onBack={home} />;
  } else if (shown === 'items') {
    screen = (
      <ItemsScreen
        tabs={can('stock') ? <StockTabs view={view} go={setView} /> : null}
        businessId={business.id}
        readOnly={!can('catalog')}
        showCosts={can('reports')}
        onBack={home}
      />
    );
  } else if (shown === 'restock') {
    screen = <RestockScreen tabs={can('stock') ? <StockTabs view={view} go={setView} /> : null} businessId={business.id} onBack={() => setView('items')} />;
  } else if (shown === 'lost') {
    screen = <LostStockScreen tabs={can('stock') ? <StockTabs view={view} go={setView} /> : null} businessId={business.id} onBack={() => setView('items')} />;
  } else if (shown === 'stockcount') {
    screen = <StockCountScreen tabs={can('stock') ? <StockTabs view={view} go={setView} /> : null} businessId={business.id} me={member} onBack={() => setView('items')} />;
  } else if (view === 'debts') {
    screen = <DebtsScreen tabs={member.role !== 'staff' ? <OwingTabs view={view} go={setView} /> : null} canWriteOff={can('debts')} showTotal={can('reports')} businessId={business.id} businessName={business.name} onBack={home} />;
  } else if (view === 'suppliers' && member.role !== 'staff') {
    screen = <SupplierDebtsScreen businessId={business.id} tabs={<OwingTabs view={view} go={setView} />} onBack={home} />;
  } else if (shown === 'expenses') {
    screen = <ExpensesScreen businessId={business.id} businessType={business.business_type} onBack={home} />;
  } else if (shown === 'profit') {
    screen = <ProfitScreen businessId={business.id} onBack={home} onHistory={() => setView('archive')} />;
  } else if (shown === 'summary') {
    screen = <SummaryScreen businessId={business.id} me={member} businessName={business.name} fullReports={can('today')} canHistory={can('reports')} onBack={home} onHistory={() => setView('archive')} />;
  } else if (shown === 'schedule') {
    screen = <ScheduleScreen businessId={business.id} me={member} onBack={home} />;
  } else if (shown === 'roster') {
    screen = <RosterScreen business={business} me={member} onBack={home} />;
  } else if (shown === 'policy') {
    screen = <PolicyScreen business={business} me={member} onBack={home} />;
  } else if (shown === 'attendance') {
    screen = <AttendanceScreen businessId={business.id} me={member} onBack={home} />;
  } else if (shown === 'notes' && notesOn) {
    screen = <NotesScreen business={business} me={member} onBack={home} onRestock={can('stock') ? () => setView('restock') : undefined} />;
  } else if (shown === 'salearchive') {
    screen = <SaleArchiveScreen businessId={business.id} canRestore={member.role !== 'staff'} onBack={home} />;
  } else if (shown === 'archive') {
    screen = <SummaryHistoryScreen businessId={business.id} businessName={business.name} onBack={() => setView('summary')} />;
  } else if (view === 'help') {
    screen = <HelpScreen businessName={business.name} onBack={() => setView('profile')} />;
  } else if (view === 'settings') {
    screen = <SettingsScreen canExport={can('reports')} canCustomize={member.role === 'owner'} onCustomize={() => setView('customize')} onAlerts={() => setView('alerts')} business={business} email={email} onBack={() => setView('profile')} />;
  } else if (view === 'alerts') {
    screen = <AlertsScreen role={member.role} canStock={can('stock')} canPolicy={can('policy')} onBack={() => setView('settings')} />;
  } else if (view === 'customize' && member.role === 'owner') {
    screen = <CustomizeScreen business={business} onBack={() => setView('settings')} />;
  } else if (view === 'profile') {
    screen = <ProfileScreen business={business} member={member} email={email} can={can} go={setView} onBack={home} onSettings={() => setView('settings')} />;
  } else if (view === 'business') {
    screen = (
      <BusinessScreen
        businesses={data!.list}
        current={business}
        member={member}
        onSwitch={(id) => void db.meta.put({ key: `active_business:${userId}`, value: id })}
      />
    );
  } else {
    screen = (
      <HomeScreen
        business={business}
        can={can}
        name={member.display_name?.split(' ')[0]}
        onProfile={() => setView('profile')}
        onJobs={() => setView('jobs')}
        onItems={() => setView('items')}
        onDebts={() => setView('debts')}
        onExpenses={() => setView('expenses')}
        onProfit={() => setView('profit')}
        onSummary={() => setView('summary')}
        onHistory={() => setView('history')}
        onArchive={() => setView('archive')}
        onSaleArchive={() => setView('salearchive')}
        onNotes={() => setView('notes')}
        onSchedule={() => setView('schedule')}
        onAttendance={() => setView('attendance')}
        onPolicy={() => setView('policy')}
        onRoster={() => setView('roster')}
        shiftToday={myShiftToday}
        policyWaiting={policyWaiting}
        clockedIn={clockedIn}
        scheduleSoon={scheduleSoon}
        notesOn={notesOn}
        notesWaiting={notesWaiting}
        onSettings={() => setView('settings')}
      />
    );
  }
  const bar = view !== 'sell';
  return (
    <VocabProvider businessType={business.business_type} businessId={business.id}>
    <PinGate>
      <div className="lg:flex">
        <SideNav business={business} view={view} go={setView} can={can} name={member.display_name ?? undefined} role={member.role} notesOn={notesOn} notesWaiting={notesWaiting} />
        <div key={business.id} className={`flex min-h-dvh min-w-0 flex-1 flex-col ${bar ? 'pb-28 lg:pb-0' : ''}`}>{screen}</div>
      </div>
      {bar && <BottomNav view={view} go={setView} />}
    </PinGate>
    </VocabProvider>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    // No internet and an old access token: Supabase reports "no session" although the sign-in is still
    // stored, and it keeps retrying the renewal for up to half a minute. So with a stored sign-in we wait
    // only a moment, then open on the stored one. Supabase goes on renewing it in the background and tells
    // us when it has a fresh one. A really cancelled sign-in is removed from storage, so it still lands
    // on the sign-in page.
    const lookup = supabase.auth.getSession().then(({ data }) => data.session);
    const found = storedSession()
      ? Promise.race([lookup, new Promise<null>((done) => { window.setTimeout(() => done(null), 2500); })])
      : lookup;
    void found.then((now) => setSession(now ?? storedSession()));
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      // Opening the reset link from an email signs the person in just long enough to choose a new password.
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setSession(next ?? (event === 'INITIAL_SESSION' ? storedSession() : null));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  let screen: ReactNode;
  if (session === undefined) screen = <Splash text="Opening BizBook…" />;
  else if (!session) screen = <AuthScreen />;
  else if (recovering) screen = <ResetPasswordScreen onDone={() => setRecovering(false)} />;
  else screen = <SignedIn session={session} />;
  return (
    <>
      {screen}
      <AppStatus />
    </>
  );
}