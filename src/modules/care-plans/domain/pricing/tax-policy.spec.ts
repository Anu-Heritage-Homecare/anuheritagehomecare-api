import { inclusiveTaxMinor, itemiseTax } from './tax-policy';

describe('tax policy (FR-01.08)', () => {
  describe('inclusive tax', () => {
    it('extracts the tax contained in a tax inclusive amount', () => {
      // 10,750 inclusive of 7.5 percent tax: 750 tax on a 10,000 net.
      expect(inclusiveTaxMinor(10_750, 750)).toBe(750);
    });

    it('rounds to the nearest minor unit', () => {
      expect(inclusiveTaxMinor(1_000, 750)).toBe(70);
    });

    it('never assumes a blanket tax when none is configured', () => {
      expect(inclusiveTaxMinor(10_000, 0)).toBe(0);
    });
  });

  describe('itemise', () => {
    it('itemises applicable tax per service line and totals it', () => {
      const breakdown = itemiseTax([
        { reference: 'nursing', grossMinor: 10_750, rateBps: 750 },
        { reference: 'companionship', grossMinor: 20_000, rateBps: 0 },
      ]);
      expect(breakdown.lines[0]).toEqual({
        reference: 'nursing',
        grossMinor: 10_750,
        rateBps: 750,
        taxMinor: 750,
        netMinor: 10_000,
      });
      expect(breakdown.lines[1].taxMinor).toBe(0);
      expect(breakdown.grossMinor).toBe(30_750);
      expect(breakdown.taxMinor).toBe(750);
      expect(breakdown.netMinor).toBe(30_000);
    });

    it('is tax free with an empty tax configuration', () => {
      const breakdown = itemiseTax([{ reference: 'visit', grossMinor: 50_000, rateBps: 0 }]);
      expect(breakdown.taxMinor).toBe(0);
      expect(breakdown.netMinor).toBe(50_000);
    });
  });
});
