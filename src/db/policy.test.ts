import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addStarterRules, approveChange, canEditPolicy, groupRules, isStale, listPolicies, pendingChanges, policyHistory, rejectChange, removeRule, saveRule, withdrawChange,
} from './policy';
import { allCategories, categoriesFor, categoryLabel, startersFor } from '../lib/policyTemplates';
import { allowed, defaultsFor } from '../lib/permissions';
import { makeBusiness, resetDb } from '../test/helpers';

const B = 'biz-1';
const owner = { role: 'owner' as const, user_id: 'u-owner', permissions: {} };
const mgr = { role: 'manager' as const, user_id: 'u-mgr', permissions: { policy: true } };
const plainMgr = { role: 'manager' as const, user_id: 'u-mgr2', permissions: {} };
const staff = { role: 'staff' as const, user_id: 'u-grace', permissions: {} };
const rule = { category: 'pricing', title: 'No discounts', body: 'Ask the owner first.', audience: 'all' as const };

beforeEach(async () => { await resetDb(); await makeBusiness(B); });

describe('who may change the rules', () => {
  it('a manager does not start with the permission, the owner switches it on', () => {
    expect(allowed(plainMgr, 'policy')).toBe(false);
    expect(defaultsFor('manager').policy).toBe(false);
    expect(defaultsFor('manager').cancel).toBe(true);
    expect([canEditPolicy(owner), canEditPolicy(mgr), canEditPolicy(plainMgr), canEditPolicy(staff)]).toEqual([true, true, false, false]);
  });
  it('staff and managers without the permission cannot save or remove', async () => {
    await expect(saveRule(B, staff, rule)).rejects.toThrow(/cannot change/);
    await expect(saveRule(B, plainMgr, rule)).rejects.toThrow(/cannot change/);
    const { change } = await saveRule(B, owner, rule);
    const [p] = await listPolicies(B, owner);
    expect(change.status).toBe('approved');
    await expect(removeRule(B, plainMgr, p)).rejects.toThrow(/cannot change/);
  });
});

describe('the owner', () => {
  it('adds, edits and removes at once, and each change is kept in the history', async () => {
    await saveRule(B, owner, rule);
    let [p] = await listPolicies(B, owner);
    expect(p.title).toBe('No discounts');
    expect(await db.outbox.count()).toBeGreaterThan(0);
    await saveRule(B, owner, { ...rule, body: 'Ask a manager first.' }, p);
    [p] = await listPolicies(B, owner);
    expect(p.body).toBe('Ask a manager first.');
    await removeRule(B, owner, p);
    expect(await listPolicies(B, owner)).toHaveLength(0);
    expect(await db.policies.count()).toBe(1);                      // hidden, not deleted
    const history = await policyHistory(B);
    expect(history.map((h) => h.action).sort()).toEqual(['add', 'edit', 'remove']);
    expect(history.find((h) => h.action === 'edit')?.prev_body).toBe('Ask the owner first.');
  });
  it('checks the wording', async () => {
    await expect(saveRule(B, owner, { ...rule, title: ' ' })).rejects.toThrow(/title/);
    await expect(saveRule(B, owner, { ...rule, category: '' })).rejects.toThrow(/heading/);
    await expect(saveRule(B, owner, { ...rule, body: 'x'.repeat(1001) })).rejects.toThrow(/1,000/);
    await saveRule(B, owner, rule);
    const [p] = await listPolicies(B, owner);
    await expect(saveRule(B, owner, rule, p)).rejects.toThrow(/Nothing was changed/);
  });
});

describe('a manager with the permission only proposes', () => {
  it('the old rule stays in force until the owner approves', async () => {
    await saveRule(B, owner, rule);
    const [p] = await listPolicies(B, owner);
    const { applied, change } = await saveRule(B, mgr, { ...rule, body: 'Up to 5% is fine.' }, p);
    expect(applied).toBe(false);
    expect(change.status).toBe('pending');
    expect((await listPolicies(B, staff))[0].body).toBe('Ask the owner first.');
    expect(await pendingChanges(B)).toHaveLength(1);
    await expect(saveRule(B, mgr, { ...rule, body: 'Another.' }, p)).rejects.toThrow(/already waiting/);
    const done = await approveChange(change, owner);
    expect(done.status).toBe('approved');
    expect(done.decided_by).toBe('u-owner');
    expect((await listPolicies(B, staff))[0].body).toBe('Up to 5% is fine.');
    expect(await pendingChanges(B)).toHaveLength(0);
  });
  it('a proposed new rule appears only when approved; a rejection keeps the reason', async () => {
    const add = (await saveRule(B, mgr, { ...rule, title: 'Gift wrapping' })).change;
    expect(await listPolicies(B, owner)).toHaveLength(0);
    const rejected = await rejectChange(add, owner, 'Not now');
    expect(rejected).toMatchObject({ status: 'rejected', decision_note: 'Not now' });
    expect(await listPolicies(B, owner)).toHaveLength(0);
    const again = (await saveRule(B, mgr, { ...rule, title: 'Gift wrapping' })).change;
    await approveChange(again, owner);
    expect((await listPolicies(B, owner)).map((r) => r.title)).toEqual(['Gift wrapping']);
  });
  it('a removal waits too', async () => {
    await saveRule(B, owner, rule);
    const [p] = await listPolicies(B, owner);
    const { change } = await removeRule(B, mgr, p);
    expect(await listPolicies(B, owner)).toHaveLength(1);
    await approveChange(change, owner);
    expect(await listPolicies(B, owner)).toHaveLength(0);
  });
  it('only the owner decides, and only once', async () => {
    const { change } = await saveRule(B, mgr, rule);
    await expect(approveChange(change, mgr)).rejects.toThrow(/Only the owner/);
    await expect(rejectChange(change, mgr, '')).rejects.toThrow(/Only the owner/);
    await approveChange(change, owner);
    await expect(approveChange(change, owner)).rejects.toThrow(/already been dealt/);
    await expect(rejectChange(change, owner, '')).rejects.toThrow(/already been dealt/);
  });
  it('the owner can reword while approving, and it says so', async () => {
    const { change } = await saveRule(B, mgr, rule);
    const done = await approveChange(change, owner, { ...rule, title: 'Discounts need approval' });
    expect(done.title).toBe('Discounts need approval');
    expect(done.decision_note).toMatch(/with changes/);
    expect((await listPolicies(B, owner))[0].title).toBe('Discounts need approval');
  });
  it('the proposer can withdraw, nobody else can', async () => {
    const { change } = await saveRule(B, mgr, rule);
    await expect(withdrawChange(change, { ...mgr, user_id: 'u-other' })).rejects.toThrow(/your own/);
    expect((await withdrawChange(change, mgr)).status).toBe('withdrawn');
    expect(await pendingChanges(B)).toHaveLength(0);
    await expect(withdrawChange(change, mgr)).rejects.toThrow(/already been dealt/);
  });
  it('warns when the rule changed after it was proposed', async () => {
    await saveRule(B, owner, rule);
    const [p] = await listPolicies(B, owner);
    const { change } = await saveRule(B, mgr, { ...rule, body: 'Manager wording' }, p);
    expect(await isStale(change)).toBe(false);
    await saveRule(B, owner, { ...rule, body: 'Owner wording' }, p);
    expect(await isStale(change)).toBe(true);
  });
});

describe('who sees which rule', () => {
  it('staff do not see rules for managers', async () => {
    await saveRule(B, owner, rule);
    await saveRule(B, owner, { ...rule, title: 'Till float', audience: 'managers' });
    await saveRule(B, owner, { ...rule, title: 'Phones', audience: 'staff' });
    expect((await listPolicies(B, staff)).map((r) => r.title).sort()).toEqual(['No discounts', 'Phones']);
    expect(await listPolicies(B, owner)).toHaveLength(3);
    expect(await listPolicies(B, mgr)).toHaveLength(3);
  });
});

describe('headings follow the business', () => {
  it('a laundry has orders and pickups, a salon appointments, a shop stock', () => {
    const keys = (t: string) => categoriesFor(t).map((c) => c.key);
    expect(keys('laundry')).toContain('pickups');
    expect(keys('laundry')).not.toContain('stock');
    expect(keys('barbing_salon')).toContain('bookings');
    expect(keys('barbing_salon')).not.toContain('stock');
    expect(keys('provision_store')).toContain('stock');
    expect(keys('provision_store')).not.toContain('pickups');
    expect(categoryLabel('laundry', 'pricing')).toBe('Orders and pricing');
    expect(categoryLabel('hair_salon', 'pricing')).toBe('Services and pricing');
    expect(categoryLabel('boutique', 'pricing')).toBe('Sales and pricing');
    expect(categoryLabel('hair_salon', 'customers')).toBe('Dealing with clients');
  });
  it('a typed heading shows as typed, and an old heading still has its words', () => {
    expect(categoryLabel('laundry', 'Delivery')).toBe('Delivery');
    expect(categoryLabel('laundry', 'stock')).toBe('Stock and restocking');
    expect(allCategories('laundry').map((c) => c.key)).toContain('stock');
  });
  it('every starter rule fits a heading of its own business type', () => {
    for (const t of ['provision_store', 'barbing_salon', 'hair_salon', 'laundry', 'electrical_appliances', 'phone_accessories', 'tailor', 'boutique', 'other', 'my own kind of shop']) {
      const keys = new Set(categoriesFor(t).map((c) => c.key));
      const rules = startersFor(t);
      expect(rules.length).toBeGreaterThan(5);
      for (const r of rules) { expect(keys.has(r.category), `${t}: ${r.title}`).toBe(true); expect(r.title.length).toBeLessThanOrEqual(80); expect(r.body.length).toBeLessThanOrEqual(1000); }
      expect(new Set(rules.map((r) => r.title)).size).toBe(rules.length);
    }
    expect(startersFor('laundry').some((r) => /stock/i.test(r.title))).toBe(false);
    expect(startersFor('barbing_salon').some((r) => /order/i.test(r.title + r.body))).toBe(false);
  });
  it('groups rules, known headings first, typed ones after, Other last', () => {
    const g = groupRules([{ category: 'other' }, { category: 'Delivery' }, { category: 'cash' }, { category: 'pricing' }], ['pricing', 'cash']);
    expect(g.map((x) => x.key)).toEqual(['pricing', 'cash', 'Delivery', 'other']);
  });
});

describe('starter rules', () => {
  it('only the owner adds them, and never twice', async () => {
    await expect(addStarterRules(B, mgr, 'laundry')).rejects.toThrow(/Only the owner/);
    const n = await addStarterRules(B, owner, 'laundry');
    expect(n).toBe(startersFor('laundry').length);
    expect(await addStarterRules(B, owner, 'laundry')).toBe(0);
    expect(await policyHistory(B)).toHaveLength(0);                 // starters are not "changes"
    const rules = await listPolicies(B, staff);
    expect(rules.some((r) => r.audience === 'managers')).toBe(false);
  });
});
