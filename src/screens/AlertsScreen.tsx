import { useEffect, useState } from 'react';
import AlertsCard from '../components/AlertsCard';
import PageHeader from '../components/PageHeader';
import { Glyph, Group, IconDisc, Row, Switch } from '../components/SettingsUI';
import { ALERT_COPY, ALL_ON, alertKindsFor, loadAlertPrefs, saveAlertPref, type AlertKind, type AlertPrefs } from '../lib/alertPrefs';
import { takesJobs } from '../lib/jobs';
import { MUTED, NOTE_WARN } from '../lib/ledgerStyle';
import { useVocab } from '../lib/vocabulary';

export default function AlertsScreen({ role, canStock, canPolicy = false, onBack }: { role: string; canStock: boolean; canPolicy?: boolean; onBack: () => void }) {
  const { businessType } = useVocab();
  const [prefs, setPrefs] = useState<AlertPrefs>(ALL_ON);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void loadAlertPrefs().then((p) => { setPrefs(p); setLoaded(true); }).catch(() => { setLoaded(true); setError('Could not load your choices. Check your connection.'); });
  }, []);

  async function flip(kind: AlertKind) {
    const next = !prefs[kind];
    setPrefs((p) => ({ ...p, [kind]: next }));
    setError('');
    try { await saveAlertPref(kind, next); } catch {
      setPrefs((p) => ({ ...p, [kind]: !next }));
      setError('Could not save that. You need a connection to change your alerts.');
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-xl lg:p-8">
      <PageHeader title="Alerts" onBack={onBack} />
      <AlertsCard />
      <Group title="Choose what reaches this phone">
        {alertKindsFor(role, canStock, canPolicy, takesJobs(businessType)).map((kind) => (
          <Row key={kind} icon={<IconDisc tone={prefs[kind] ? 'green' : 'gold'}><Glyph name="bell" /></IconDisc>}
            title={ALERT_COPY[kind].title} sub={ALERT_COPY[kind].sub} onClick={loaded ? () => void flip(kind) : undefined}
            trailing={<Switch on={prefs[kind]} />} />
        ))}
      </Group>
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      <p className={`px-1 text-[13px] leading-snug ${MUTED}`}>
        Your choices follow you to every phone you use. An alert only says something is waiting: open BizBook to see the details. On a locked screen, notes show the first words of the note.
      </p>
    </main>
  );
}
