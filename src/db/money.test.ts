import { describe, expect, it } from 'vitest';
import { formatNaira, lineTotal, nairaToKobo, weightedAverageCost } from './money';

describe('nairaToKobo', () => {
  it.each([
    ['1250', 125000], ['1,250.50', 125050], ['₦1,250', 125000], ['0.5', 50], ['1250.', 125000], [' 99 ', 9900], [1500, 150000],
  ])('reads %s', (input, kobo) => expect(nairaToKobo(input)).toBe(kobo));

  it.each(['', 'abc', '12.345', '-5', '1.2.3', '12e3', '₦'])('rejects %j', (input) => expect(nairaToKobo(input)).toBeNull());
});

describe('formatNaira', () => {
  it('drops .00 and keeps real kobo', () => {
    expect(formatNaira(125000)).toBe('₦1,250');
    expect(formatNaira(125050)).toBe('₦1,250.50');
    expect(formatNaira(5)).toBe('₦0.05');
    expect(formatNaira(0)).toBe('₦0');
  });
  it('puts the minus sign first', () => expect(formatNaira(-125000)).toBe('-₦1,250'));
  it('handles large amounts', () => expect(formatNaira(123_456_789_00)).toBe('₦123,456,789'));
});

describe('lineTotal', () => {
  it('rounds to the nearest kobo', () => {
    expect(lineTotal(3, 500_000)).toBe(1_500_000);
    expect(lineTotal(0.5, 333)).toBe(167);
    expect(lineTotal(1 / 3, 100)).toBe(33);
  });
  it('never returns fractions', () => expect(Number.isInteger(lineTotal(2.345, 777))).toBe(true));
});

describe('weightedAverageCost', () => {
  it('averages old and new stock', () => expect(weightedAverageCost(10, 100, 10, 120)).toBe(110));
  it('uses the new cost when nothing is on hand', () => expect(weightedAverageCost(0, 100, 5, 130)).toBe(130));
  it('uses the new cost when the old cost is unknown', () => expect(weightedAverageCost(10, null, 5, 130)).toBe(130));
  it('ignores negative stock on hand', () => expect(weightedAverageCost(-4, 100, 5, 130)).toBe(130));
  it('weights by quantity', () => expect(weightedAverageCost(30, 100, 10, 200)).toBe(125));
});
