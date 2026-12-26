import { describe, expect, it } from 'vitest';
import { vocabFor } from './vocabulary';

describe('words for each kind of business', () => {
  it('a laundry talks about orders and services, not sales and stock', () => {
    const v = vocabFor('laundry');
    expect(v.newSale).toBe('New order');
    expect(v.history).toBe('Order history');
    expect(v.items).toBe('Services');
    expect(v.stockTabs).toBe(false);
    expect(v.sold).toBe('Earned today');
  });
  it('a tailor gets the same order words', () => {
    expect(vocabFor('tailor').newSale).toBe('New order');
  });
  it('a barber or salon talks about services and clients', () => {
    for (const t of ['barbing_salon', 'hair_salon']) {
      const v = vocabFor(t);
      expect(v.newSale).toBe('New service');
      expect(v.customers).toBe('Clients');
      expect(v.stockTabs).toBe(false);
    }
  });
  it('a shop, or a type someone typed themselves, keeps the shop words', () => {
    for (const t of ['provision_store', 'boutique', 'other', 'Pharmacy', '', undefined]) {
      const v = vocabFor(t);
      expect(v.newSale).toBe('New sale');
      expect(v.itemsAndStock).toBe('Items and stock');
      expect(v.stockTabs).toBe(true);
    }
  });
  it('names the drop-off work to suit each business', () => {
    expect(vocabFor('laundry').job.title).toBe('Pickups');
    expect(vocabFor('tailor').job.newJob).toBe('New drop-off');
    expect(vocabFor('hair_salon').job.title).toBe('Bookings');
    expect(vocabFor('hair_salon').job.status.collected).toBe('Done');
    expect(vocabFor('other').job.title).toBe('Jobs');
  });
  it('gets the grammar right for one or many', () => {
    expect(vocabFor('laundry').job.late(1)).toBe('1 pickup is past the pickup date');
    expect(vocabFor('laundry').job.late(3)).toBe('3 pickups are past the pickup date');
    expect(vocabFor('hair_salon').job.late(2)).toBe('2 bookings are past its date');
  });
  it('writes a friendly message to the customer in the right words', () => {
    expect(vocabFor('laundry').job.readyMessage('Ngozi', 'Ada Laundry')).toContain('Ngozi');
    expect(vocabFor('laundry').job.lateMessage('Ngozi', 'Ada Laundry')).toContain('waiting for you');
  });
  it('every kind has every word filled in', () => {
    for (const t of ['laundry', 'barbing_salon', 'provision_store']) {
      for (const [key, value] of Object.entries(vocabFor(t))) expect(value, `${t}.${key}`).not.toBe('');
    }
  });
});
