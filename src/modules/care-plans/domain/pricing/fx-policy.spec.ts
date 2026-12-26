import { Currency } from '@shared/domain/currency.enum';
import { ValidationException } from '@shared/domain/domain-exception';
import {
  FX_DEFAULT_BUFFER_BPS,
  FX_MAX_BUFFER_BPS,
  FxQuote,
  assertFxBufferBps,
  bufferedFxRate,
  isFxQuoteValid,
  quoteFx,
} from './fx-policy';

// 16,000 naira (1,600,000 kobo) at 1,600 NGN per USD is 10.00 dollars (1,000 cents),
// so the rate is 1000 / 1,600,000 display minor per base minor.
const RATE = 1_000 / 1_600_000;
const quotedAt = new Date('2026-12-21T10:00:00.000Z');

const quote = (bufferBps: number): FxQuote =>
  quoteFx({
    baseCurrency: Currency.NigerianNaira,
    displayCurrency: Currency.UnitedStatesDollar,
    baseMinor: 1_600_000,
    rate: RATE,
    bufferBps,
    quotedAt,
  });

describe('fx policy (FR-01.08)', () => {
  describe('buffer', () => {
    it('defaults to zero and allows up to 5 percent', () => {
      expect(FX_DEFAULT_BUFFER_BPS).toBe(0);
      expect(FX_MAX_BUFFER_BPS).toBe(500);
      expect(() => assertFxBufferBps(0)).not.toThrow();
      expect(() => assertFxBufferBps(500)).not.toThrow();
    });

    it('rejects a negative, oversized or fractional buffer', () => {
      expect(() => assertFxBufferBps(-1)).toThrow(ValidationException);
      expect(() => assertFxBufferBps(501)).toThrow(ValidationException);
      expect(() => assertFxBufferBps(2.5)).toThrow(ValidationException);
    });

    it('applies the buffer as a margin on the rate', () => {
      expect(bufferedFxRate(1, 500)).toBeCloseTo(1.05, 10);
    });
  });

  describe('quote', () => {
    it('converts the base amount at the approved rate with no buffer', () => {
      expect(quote(0).displayMinor).toBe(1_000);
    });

    it('pads the display amount by the buffer', () => {
      // 5 percent buffer on 1,000 cents is 1,050 cents.
      expect(quote(500).displayMinor).toBe(1_050);
    });

    it('stamps a 15 minute validity window', () => {
      const q = quote(0);
      expect(q.expiresAt.toISOString()).toBe('2026-12-21T10:15:00.000Z');
    });
  });

  describe('validity', () => {
    const q = quote(0);

    it('is valid inside the window and expired after it', () => {
      expect(isFxQuoteValid(q, new Date('2026-12-21T10:14:59.000Z'))).toBe(true);
      expect(isFxQuoteValid(q, new Date('2026-12-21T10:15:00.000Z'))).toBe(false);
      expect(isFxQuoteValid(q, new Date('2026-12-21T10:20:00.000Z'))).toBe(false);
    });
  });
});
