// Business policy: the written rules of the business.
// The owner changes a rule and it takes effect at once. A manager who has been given the permission can only
// propose a change; the old rule stays in force until the owner approves. Every change is kept as history.
import { allowed } from '../lib/permissions';
import { startersFor, type StarterRule } from '../lib/policyTemplates';
import { db, saveRow, stamp } from './db';
import type { Member, Policy, PolicyAction, PolicyAudience, PolicyChange, Uuid } from './types';

type Who = Pick<Member, 'role' | 'user_id' | 'permissions'>;

export const canEditPolicy = (me: Pick<Member, 'role' | 'permissions'>) => me.role === 'owner' || allowed(me, 'policy');
export const isOwner = (me: Pick<Member, 'role'>) => me.role === 'owner';

export interface RuleInput { category: string; title: string; body: string; audience: PolicyAudience }

function clean(input: RuleInput): RuleInput {
  const title = input.title.trim().replace(/\s+/g, ' ');
  const category = input.category.trim().replace(/\s+/g, ' ');
  const body = input.body.trim();
  if (title.length < 2) throw new Error('Give the rule a short title.');
  if (title.length > 80) throw new Error('Keep the title under 80 letters.');
  if (!category) throw new Error('Choose a heading for this rule.');
  if (category.length > 40) throw new Error('Keep the heading under 40 letters.');
  if (body.length > 1000) throw new Error('Keep the rule under 1,000 letters.');
  return { category, title, body, audience: input.audience };
}

/** Which rules this person may read. Staff do not see rules meant for managers. */
export const visibleTo = (me: Pick<Member, 'role'>, p: Pick<Policy, 'audience'>) => me.role !== 'staff' || p.audience !== 'managers';

export async function listPolicies(businessId: Uuid, me: Pick<Member, 'role'>): Promise<Policy[]> {
  return (await db.policies.where('business_id').equals(businessId).toArray())
    .filter((p) => !p.deleted_at && visibleTo(me, p))
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
}

export async function pendingChanges(businessId: Uuid): Promise<PolicyChange[]> {
  return (await db.policy_changes.where('business_id').equals(businessId).toArray())
    .filter((c) => !c.deleted_at && c.status === 'pending')
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** Decided changes, newest first. */
export async function policyHistory(businessId: Uuid, limit = 50): Promise<PolicyChange[]> {
  return (await db.policy_changes.where('business_id').equals(businessId).toArray())
    .filter((c) => !c.deleted_at && c.status !== 'pending')
    .sort((a, b) => (b.decided_at ?? b.updated_at).localeCompare(a.decided_at ?? a.updated_at))
    .slice(0, limit);
}

const snapshot = (p: Policy | undefined) => ({
  prev_category: p?.category ?? null, prev_title: p?.title ?? null, prev_body: p?.body ?? null, prev_audience: p?.audience ?? null,
});

/** Apply an approved change to the rules themselves. Only ever runs on the owner's device. */
async function apply(c: Pick<PolicyChange, 'action' | 'policy_id' | 'business_id' | 'category' | 'title' | 'body' | 'audience'>, by: Uuid): Promise<void> {
  const current = await db.policies.get(c.policy_id);
  if (c.action === 'add') {
    if (current && !current.deleted_at) return;                        // already applied
    const last = (await db.policies.where('business_id').equals(c.business_id).toArray()).filter((p) => !p.deleted_at && p.category === c.category);
    const row = await stamp<Policy>(c.business_id, { category: c.category, title: c.title, body: c.body, audience: c.audience, position: last.reduce((m, p) => Math.max(m, p.position), 0) + 1, created_by: by });
    await saveRow('policies', { ...row, id: c.policy_id });
  } else if (current) {
    await saveRow('policies', c.action === 'remove'
      ? { ...current, deleted_at: new Date().toISOString() }
      : { ...current, category: c.category, title: c.title, body: c.body, audience: c.audience });
  }
}

const TABLES = [db.policies, db.policy_changes, db.outbox, db.meta];

/** Add a rule (no `existing`) or change one. Returns whether it took effect now, or is waiting for the owner. */
export async function saveRule(businessId: Uuid, me: Who, input: RuleInput, existing?: Policy, now = new Date()): Promise<{ applied: boolean; change: PolicyChange }> {
  if (!canEditPolicy(me)) throw new Error('You cannot change the business policy.');
  const rule = clean(input);
  const action: PolicyAction = existing ? 'edit' : 'add';
  if (existing && existing.category === rule.category && existing.title === rule.title && existing.body === rule.body && existing.audience === rule.audience) throw new Error('Nothing was changed.');
  if (existing && !isOwner(me) && (await pendingChanges(businessId)).some((c) => c.policy_id === existing.id)) throw new Error('A change to this rule is already waiting for the owner.');
  const policyId = existing?.id ?? crypto.randomUUID();
  const owner = isOwner(me);
  const stamped = now.toISOString();
  const row = await stamp<PolicyChange>(businessId, {
    policy_id: policyId, action, status: owner ? 'approved' : 'pending', ...rule, ...snapshot(existing),
    proposed_by: me.user_id, decided_by: owner ? me.user_id : null, decided_at: owner ? stamped : null, decision_note: null, created_by: me.user_id,
  });
  const change = await db.transaction('rw', TABLES, async () => {
    const saved = await saveRow('policy_changes', row);
    if (owner) await apply(saved, me.user_id);
    return saved;
  });
  return { applied: owner, change };
}

/** Remove a rule. The row is kept, hidden, and the history shows what it said. */
export async function removeRule(businessId: Uuid, me: Who, existing: Policy, now = new Date()): Promise<{ applied: boolean; change: PolicyChange }> {
  if (!canEditPolicy(me)) throw new Error('You cannot change the business policy.');
  if (!isOwner(me) && (await pendingChanges(businessId)).some((c) => c.policy_id === existing.id)) throw new Error('A change to this rule is already waiting for the owner.');
  const owner = isOwner(me);
  const row = await stamp<PolicyChange>(businessId, {
    policy_id: existing.id, action: 'remove', status: owner ? 'approved' : 'pending',
    category: existing.category, title: existing.title, body: existing.body, audience: existing.audience, ...snapshot(existing),
    proposed_by: me.user_id, decided_by: owner ? me.user_id : null, decided_at: owner ? now.toISOString() : null, decision_note: null, created_by: me.user_id,
  });
  const change = await db.transaction('rw', TABLES, async () => {
    const saved = await saveRow('policy_changes', row);
    if (owner) await apply(saved, me.user_id);
    return saved;
  });
  return { applied: owner, change };
}

/** Has the rule changed since this was proposed? The owner is warned, because the before-and-after may no longer match. */
export async function isStale(c: PolicyChange): Promise<boolean> {
  if (c.action === 'add') return false;
  const cur = await db.policies.get(c.policy_id);
  if (!cur || cur.deleted_at) return true;
  return cur.category !== c.prev_category || cur.title !== c.prev_title || cur.body !== c.prev_body || cur.audience !== c.prev_audience;
}

/** The stored copy of a change, so a stale object in memory can never be decided twice. */
async function fresh(c: PolicyChange): Promise<PolicyChange> {
  const stored = await db.policy_changes.get(c.id);
  if (!stored || stored.deleted_at) throw new Error('This change is no longer there.');
  if (stored.status !== 'pending') throw new Error('This change has already been dealt with.');
  return stored;
}

/** The owner approves, optionally rewording first. */
export async function approveChange(c: PolicyChange, me: Who, edited?: RuleInput, now = new Date()): Promise<PolicyChange> {
  if (!isOwner(me)) throw new Error('Only the owner can approve a rule change.');
  c = await fresh(c);
  const rule = edited && c.action !== 'remove' ? clean(edited) : { category: c.category, title: c.title, body: c.body, audience: c.audience };
  const reworded = rule.category !== c.category || rule.title !== c.title || rule.body !== c.body || rule.audience !== c.audience;
  return db.transaction('rw', TABLES, async () => {
    const saved = await saveRow('policy_changes', {
      ...c, ...rule, status: 'approved' as const, decided_by: me.user_id, decided_at: now.toISOString(),
      decision_note: reworded ? 'Approved with changes by the owner.' : null,
    });
    await apply(saved, me.user_id);
    return saved;
  });
}

export async function rejectChange(c: PolicyChange, me: Who, note: string, now = new Date()): Promise<PolicyChange> {
  if (!isOwner(me)) throw new Error('Only the owner can turn down a rule change.');
  c = await fresh(c);
  const reason = note.trim();
  if (reason.length > 300) throw new Error('Keep the reason under 300 letters.');
  return db.transaction('rw', TABLES, () => saveRow('policy_changes', { ...c, status: 'rejected' as const, decided_by: me.user_id, decided_at: now.toISOString(), decision_note: reason || null }));
}

/** A manager takes back their own proposal while it is still waiting. */
export async function withdrawChange(c: PolicyChange, me: Who): Promise<PolicyChange> {
  if (c.proposed_by !== me.user_id) throw new Error('You can only take back your own proposal.');
  c = await fresh(c);
  return db.transaction('rw', TABLES, () => saveRow('policy_changes', { ...c, status: 'withdrawn' as const }));
}

/** First-time help: the owner adds the starter rules for this kind of business. Nothing is added twice. */
export async function addStarterRules(businessId: Uuid, me: Who, businessType: string): Promise<number> {
  if (!isOwner(me)) throw new Error('Only the owner can add the starter rules.');
  const have = new Set((await db.policies.where('business_id').equals(businessId).toArray()).filter((p) => !p.deleted_at).map((p) => `${p.category}|${p.title}`));
  const fresh: StarterRule[] = startersFor(businessType).filter((r) => !have.has(`${r.category}|${r.title}`));
  const next = new Map<string, number>();
  await db.transaction('rw', TABLES, async () => {
    for (const r of fresh) {
      const position = (next.get(r.category) ?? 0) + 1;
      next.set(r.category, position);
      await saveRow('policies', await stamp<Policy>(businessId, { ...r, position, created_by: me.user_id }));
    }
  });
  return fresh.length;
}

/** Rules grouped under their headings, known headings first in the template's order, typed ones after. */
export function groupRules<T extends { category: string }>(rules: T[], order: string[]): { key: string; rules: T[] }[] {
  const keys = [...new Set(rules.map((r) => r.category))];
  const rank = (k: string) => (k === 'other' ? 1000 : order.includes(k) ? order.indexOf(k) : 500);
  return keys.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((key) => ({ key, rules: rules.filter((r) => r.category === key) }));
}
