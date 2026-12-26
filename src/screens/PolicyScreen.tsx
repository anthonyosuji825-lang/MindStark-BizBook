import { useState } from 'react';
import FormSheet from '../components/FormSheet';
import Icon from '../components/Icon';
import PageHeader from '../components/PageHeader';
import { db } from '../db/db';
import {
  addStarterRules, approveChange, canEditPolicy, groupRules, isOwner, isStale, listPolicies, pendingChanges, policyHistory, rejectChange, removeRule, saveRule, withdrawChange,
  type RuleInput,
} from '../db/policy';
import type { Business, Member, Policy, PolicyAudience, PolicyChange } from '../db/types';
import { CARD, EYEBROW, FIELD, GHOST, MUTED, NOTE_OK, NOTE_WARN, PRIMARY } from '../lib/ledgerStyle';
import { AUDIENCE_LABEL, categoriesFor, categoryLabel, startersFor } from '../lib/policyTemplates';
import { useLive } from '../lib/useBusinessData';

const SMALL_FIELD = `${FIELD} !h-12 !px-3 !text-[15.5px]`;
const NEW_HEADING = '__new__';
const AUDIENCES: PolicyAudience[] = ['all', 'staff', 'managers'];
const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short' }).format(new Date(iso)) : '');
const ACTION_WORD = { add: 'add a rule', edit: 'change a rule', remove: 'remove a rule' } as const;

function Chip({ children, tone = 'plain' }: { children: string; tone?: 'plain' | 'warn' }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${tone === 'warn' ? 'bg-[#FFF4DC] text-[#8A5A00] dark:bg-[#FFD27A]/15 dark:text-[#FFD27A]' : 'bg-[#ECEBE4] text-[#555A4D] dark:bg-white/10 dark:text-[#B4C3B9]'}`}>{children}</span>;
}

/** Add, change or (for the owner) reword a proposal. A manager's save is sent to the owner, and says so. */
function RuleForm({ business, me, entry, approving, onClose }: {
  business: Business; me: Member; entry?: Policy; approving?: PolicyChange; onClose: (message?: string) => void;
}) {
  const source = approving ?? entry;
  const headings = categoriesFor(business.business_type);
  const known = (k: string) => headings.some((h) => h.key === k);
  const startKey = source?.category ?? headings[0].key;
  const [heading, setHeading] = useState(source && !known(startKey) ? NEW_HEADING : startKey);
  const [typed, setTyped] = useState(source && !known(startKey) ? startKey : '');
  const [title, setTitle] = useState(source?.title ?? '');
  const [body, setBody] = useState(source?.body ?? '');
  const [audience, setAudience] = useState<PolicyAudience>(source?.audience ?? 'all');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const owner = isOwner(me);
  const input = (): RuleInput => ({ category: heading === NEW_HEADING ? typed : heading, title, body, audience });
  const seg = (on: boolean) => `min-h-10 rounded-[10px] text-[13.5px] font-bold transition active:scale-95 ${on ? 'bg-[#FFFDF8] text-[#14653A] shadow-[0_1px_3px_rgba(29,42,34,0.18)] dark:bg-[#2A3A30] dark:text-[#8FD6AC]' : MUTED}`;

  async function run(fn: () => Promise<string>) {
    setBusy(true); setError('');
    try { onClose(await fn()); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  const save = () => run(async () => {
    if (approving) { await approveChange(approving, me, input()); return 'Approved, and the rule is updated.'; }
    const r = await saveRule(business.id, me, input(), entry);
    return r.applied ? 'Saved.' : 'Sent to the owner for approval. The old rule stays until then.';
  });
  const remove = () => run(async () => {
    const r = await removeRule(business.id, me, entry!);
    return r.applied ? 'Rule removed.' : 'Sent to the owner for approval. The rule stays until then.';
  });

  const footer = (
    <div className="flex flex-col gap-2">
      {!owner && !approving && <p className={`text-[13px] leading-snug ${MUTED}`}>The owner has to approve this before it changes. The current rule stays in force until then.</p>}
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      <button type="button" disabled={busy} onClick={() => void save()} className={PRIMARY}>
        {busy ? 'Saving…' : approving ? 'Approve with these words' : owner ? (entry ? 'Save changes' : 'Add rule') : 'Send for approval'}
      </button>
      {entry && !approving && (confirm ? (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => void remove()} className={`${GHOST} flex-1 font-bold !text-[#A12A1D] dark:!text-[#FFB4A8]`}>{owner ? 'Yes, remove it' : 'Yes, ask to remove'}</button>
          <button type="button" onClick={() => setConfirm(false)} className={`${GHOST} flex-1`}>Keep it</button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="min-h-11 text-[15px] font-bold text-[#A12A1D] dark:text-[#FFB4A8]">{owner ? 'Remove this rule' : 'Ask to remove this rule'}</button>
      ))}
    </div>
  );

  return (
    <FormSheet title={approving ? 'Reword and approve' : entry ? 'Change this rule' : 'Add a rule'} onClose={() => onClose()} footer={footer}>
      <div className="flex flex-col gap-5 pt-1">
        <label className="flex flex-col gap-1.5">
          <span className={EYEBROW}>Heading</span>
          <select value={heading} onChange={(e) => setHeading(e.target.value)} className={SMALL_FIELD}>
            {headings.map((h) => <option key={h.key} value={h.key}>{h.label}</option>)}
            {source && !known(source.category) && source.category && heading !== NEW_HEADING && <option value={source.category}>{categoryLabel(business.business_type, source.category)}</option>}
            <option value={NEW_HEADING}>Another heading…</option>
          </select>
          {heading === NEW_HEADING && <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={40} placeholder="e.g. Deliveries" className={SMALL_FIELD} />}
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={EYEBROW}>Rule</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="e.g. No discounts without a manager" className={SMALL_FIELD} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={EYEBROW}>Explain it (optional)</span>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={1000} placeholder="What should people do, and when?" className={`${FIELD} !h-auto resize-none py-3 !text-base`} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className={EYEBROW}>Who is it for?</span>
          <div role="radiogroup" aria-label="Who is it for" className="grid grid-cols-3 gap-1 rounded-[14px] bg-[#1D2A22]/[0.06] p-1 dark:bg-white/[0.07]">
            {AUDIENCES.map((a) => <button key={a} type="button" role="radio" aria-checked={audience === a} onClick={() => setAudience(a)} className={seg(audience === a)}>{AUDIENCE_LABEL[a]}</button>)}
          </div>
        </div>
      </div>
    </FormSheet>
  );
}

/** A change waiting for the owner. The owner sees before and after, and can approve, reword or decline. */
function Waiting({ c, who, business, me, onReword, onDone }: {
  c: PolicyChange; who: string; business: Business; me: Member; onReword: () => void; onDone: (m: string) => void;
}) {
  const owner = isOwner(me);
  const stale = useLive(() => isStale(c), false, [c.id, c.updated_at]);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const label = (k: string) => categoryLabel(business.business_type, k);
  async function run(fn: () => Promise<string>) {
    setBusy(true); setError('');
    try { onDone(await fn()); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  return (
    <li className={`${CARD} flex flex-col gap-2.5 p-4`}>
      <p className="text-[14px] font-bold">{who} wants to {ACTION_WORD[c.action]} <span className={`font-normal ${MUTED}`}>· {when(c.created_at)}</span></p>
      {c.action === 'edit' && c.prev_title !== null && (
        <div className="rounded-[12px] bg-[#1D2A22]/[0.05] p-3 dark:bg-white/[0.06]">
          <p className={EYEBROW}>Now</p>
          <p className="mt-1 text-[14.5px] font-bold">{c.prev_title}</p>
          {c.prev_body && <p className={`whitespace-pre-wrap break-words text-[14px] ${MUTED}`}>{c.prev_body}</p>}
        </div>
      )}
      <div className={`rounded-[12px] p-3 ${c.action === 'remove' ? 'bg-[#F8E3DF] dark:bg-[#FFB4A8]/10' : 'bg-[#DDF0E2] dark:bg-[#8FD6AC]/10'}`}>
        <p className={EYEBROW}>{c.action === 'remove' ? 'To be removed' : c.action === 'add' ? 'New rule' : 'Proposed'} · {label(c.category)}{c.audience !== 'all' ? ` · ${AUDIENCE_LABEL[c.audience]}` : ''}</p>
        <p className="mt-1 text-[14.5px] font-bold">{c.title}</p>
        {c.body && <p className="whitespace-pre-wrap break-words text-[14px]">{c.body}</p>}
      </div>
      {stale && owner && <p className={NOTE_WARN}>This rule has been changed since it was proposed. Check the wording above before you approve.</p>}
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}
      {owner ? (declining ? (
        <div className="flex flex-col gap-2">
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason (optional), so they know why" className={SMALL_FIELD} />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void run(async () => { await rejectChange(c, me, reason); return 'Turned down.'; })} className={`${GHOST} flex-1 font-bold !text-[#A12A1D] dark:!text-[#FFB4A8]`}>Turn it down</button>
            <button type="button" onClick={() => setDeclining(false)} className={`${GHOST} flex-1`}>Back</button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <button type="button" disabled={busy} onClick={() => void run(async () => { await approveChange(c, me); return 'Approved, and the rule is updated.'; })} className="min-h-11 rounded-[14px] bg-gradient-to-br from-[#14653A] to-[#0F4A2C] text-[14.5px] font-extrabold text-white active:scale-95 disabled:opacity-60">Approve</button>
          {c.action !== 'remove' ? <button type="button" onClick={onReword} className={`${GHOST} !min-h-11 !px-2 !text-[14.5px] font-bold`}>Reword</button> : <span />}
          <button type="button" onClick={() => setDeclining(true)} className={`${GHOST} !min-h-11 !px-2 !text-[14.5px] font-bold`}>Decline</button>
        </div>
      )) : (
        <button type="button" disabled={busy || c.proposed_by !== me.user_id} onClick={() => void run(async () => { await withdrawChange(c, me); return 'Taken back.'; })} className={`${GHOST} !min-h-11 font-bold`}>Take it back</button>
      )}
    </li>
  );
}

/** The business policy: the written rules, filed under headings that fit this kind of business. */
export default function PolicyScreen({ business, me, onBack }: { business: Business; me: Member; onBack: () => void }) {
  const editor = canEditPolicy(me);
  const owner = isOwner(me);
  const [form, setForm] = useState<{ entry?: Policy; approving?: PolicyChange } | null>(null);
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showHistory, setShowHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const rules = useLive(() => listPolicies(business.id, me), [] as Policy[], [business.id, me.role]);
  const pending = useLive(() => (editor ? pendingChanges(business.id) : Promise.resolve([] as PolicyChange[])), [] as PolicyChange[], [business.id, editor]);
  const history = useLive(() => (editor && showHistory ? policyHistory(business.id, 30) : Promise.resolve([] as PolicyChange[])), [] as PolicyChange[], [business.id, editor, showHistory]);
  const names = useLive(async () => new Map((await db.members.where('business_id').equals(business.id).toArray()).map((m) => [m.user_id, m.display_name?.split(' ')[0] || 'Someone'])), new Map<string, string>(), [business.id]);
  const nameOf = (id: string | null) => (id === me.user_id ? 'You' : (id && names.get(id)) || 'Someone');

  const order = categoriesFor(business.business_type).map((c) => c.key);
  const groups = groupRules(rules, order);
  const waitingFor = new Set(pending.map((c) => c.policy_id));
  const mine = owner ? pending : pending.filter((c) => c.proposed_by === me.user_id);
  const starters = startersFor(business.business_type).length;
  const done = (m?: string) => { setForm(null); if (m) setMessage(m); };

  async function addStarters() {
    setBusy(true); setError(''); setMessage('');
    try { const n = await addStarterRules(business.id, me, business.business_type); setMessage(n ? `Added ${n} starter rules. Change anything that does not fit your business.` : 'They are already there.'); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 p-4 pb-10 lg:max-w-3xl lg:p-8">
      <PageHeader title="Business policy" onBack={onBack} action={editor && (
        <button type="button" onClick={() => { setForm({}); setMessage(''); }} aria-label="Add a rule"
          className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#14653A] to-[#0F4A2C] text-white shadow-[0_10px_18px_-8px_rgba(15,74,44,0.8)] transition active:scale-95"><Icon name="plus" size={22} /></button>
      )} />

      <p className={`text-[14.5px] leading-snug ${MUTED}`}>
        {owner ? 'The written rules of your business. Everyone on the team can read them here.'
          : editor ? 'The written rules of the business. You can propose changes, and the owner approves them.'
          : 'The rules of the business. Ask the owner or a manager if something is not clear.'}
      </p>

      {message && <p role="status" className={NOTE_OK}>{message}</p>}
      {error && <p role="alert" className={NOTE_WARN}>{error}</p>}

      {mine.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className={EYEBROW}>{owner ? `Waiting for your approval · ${mine.length}` : 'Waiting for the owner'}</h2>
          <ul className="flex flex-col gap-3">
            {mine.map((c) => <Waiting key={c.id} c={c} who={nameOf(c.proposed_by)} business={business} me={me} onReword={() => setForm({ approving: c })} onDone={(m) => setMessage(m)} />)}
          </ul>
        </section>
      )}

      {rules.length === 0 ? (
        <section className={`${CARD} flex flex-col items-center gap-3 p-6 text-center`}>
          <span className="grid size-12 place-items-center rounded-full bg-[#DDF0E2] text-[#14653A] dark:bg-[#8FD6AC]/15 dark:text-[#8FD6AC]"><Icon name="summary" size={24} /></span>
          <p className="text-[17px] font-extrabold">No rules written yet</p>
          {owner ? (
            <>
              <p className={`text-[14px] leading-snug ${MUTED}`}>Start with {starters} suggested rules for your kind of business, then change what does not fit. Or write your own.</p>
              <button type="button" disabled={busy} onClick={() => void addStarters()} className={PRIMARY}>{busy ? 'Adding…' : 'Add the starter rules'}</button>
              <button type="button" onClick={() => setForm({})} className={`${GHOST} w-full`}>Write my own</button>
            </>
          ) : <p className={`text-[14px] leading-snug ${MUTED}`}>{editor ? 'Add the first rule. The owner will be asked to approve it.' : 'The owner has not written the rules yet.'}</p>}
        </section>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((g) => {
            const isOpen = open[g.key] ?? true;
            return (
              <section key={g.key} className="flex flex-col gap-2">
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [g.key]: !isOpen })} className="flex min-h-11 items-center justify-between gap-3 text-left">
                  <span className={EYEBROW}>{categoryLabel(business.business_type, g.key)} · {g.rules.length}</span>
                  <span className={`transition-transform ${MUTED} ${isOpen ? 'rotate-90' : ''}`}><Icon name="chevron" size={18} /></span>
                </button>
                {isOpen && (
                  <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
                    {g.rules.map((r) => (
                      <li key={r.id}>
                        <button type="button" disabled={!editor} onClick={() => { setForm({ entry: r }); setMessage(''); }} className="flex w-full flex-col gap-1 px-4 py-3.5 text-left">
                          <span className="text-[15.5px] font-bold leading-snug">{r.title}</span>
                          {r.body && <span className={`whitespace-pre-wrap break-words text-[14.5px] leading-snug ${MUTED}`}>{r.body}</span>}
                          <span className="flex flex-wrap gap-1.5 empty:hidden">
                            {r.audience !== 'all' && <Chip>{AUDIENCE_LABEL[r.audience]}</Chip>}
                            {editor && waitingFor.has(r.id) && <Chip tone="warn">Change waiting</Chip>}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {editor && (
        <section className="flex flex-col gap-2">
          <button type="button" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)} className="flex min-h-11 items-center justify-between text-left">
            <span className={EYEBROW}>History of changes</span>
            <span className={`transition-transform ${MUTED} ${showHistory ? 'rotate-90' : ''}`}><Icon name="chevron" size={18} /></span>
          </button>
          {showHistory && (history.length === 0 ? <p className={`text-[14px] ${MUTED}`}>No changes yet.</p> : (
            <ul className={`${CARD} divide-y divide-[#E4DFCF] dark:divide-[#2A3A30]`}>
              {history.map((h) => (
                <li key={h.id} className="flex flex-col gap-0.5 px-4 py-3">
                  <span className="text-[14.5px] font-bold leading-snug">{h.title}</span>
                  <span className={`text-[13px] leading-snug ${MUTED}`}>
                    {h.status === 'approved' && h.proposed_by === h.decided_by ? `${nameOf(h.proposed_by)} ${h.action === 'add' ? 'added it' : h.action === 'edit' ? 'changed it' : 'removed it'}`
                      : h.status === 'approved' ? `${nameOf(h.proposed_by)} proposed to ${ACTION_WORD[h.action]}, ${nameOf(h.decided_by)} approved`
                      : h.status === 'rejected' ? `${nameOf(h.proposed_by)} proposed to ${ACTION_WORD[h.action]}, ${nameOf(h.decided_by)} turned it down`
                      : `${nameOf(h.proposed_by)} took back a proposal`} · {when(h.decided_at ?? h.updated_at)}
                  </span>
                  {h.decision_note && <span className={`text-[13px] italic ${MUTED}`}>“{h.decision_note}”</span>}
                  {h.status === 'approved' && h.action === 'edit' && h.prev_body !== null && h.prev_body !== h.body && <span className={`text-[12.5px] ${MUTED}`}>Before: {h.prev_body || '(no explanation)'}</span>}
                </li>
              ))}
            </ul>
          ))}
        </section>
      )}

      {form && <RuleForm business={business} me={me} entry={form.entry} approving={form.approving} onClose={done} />}
    </main>
  );
}
