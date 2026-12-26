import { Currency } from '@shared/domain/currency.enum';
import { ValidationException } from '@shared/domain/domain-exception';

/** How long a foreign currency display quote stays valid (FR-01.08). */
export const FX_QUOTE_VALIDITY_MINUTES = 15;

/** The maximum configurable FX buffer, in basis points (0 to 5 percent). */
export const FX_MAX_BUFFER_BPS = 500;

/** The default FX buffer, in basis points (proposed 0 percent). */
export const FX_DEFAULT_BUFFER_BPS = 0;

/**
 * A timestamped foreign currency display quote (FR-01.08). The ledger and actual
 * charge are always in the base currency; the display amount is the base converted
 * at the approved rate plus the buffer, valid for a short window. The rate is
 * `displayMinor` per one `baseMinor`, so it carries the two currencies' scales.
 */
export interface FxQuote {
  baseCurrency: Currency;
  displayCurrency: Currency;
  baseMinor: number;
  /** Approved rate: display minor units per one base minor unit. */
  rate: number;
  bufferBps: number;
  /** The rate after the buffer margin is applied. */
  bufferedRate: number;
  displayMinor: number;
  quotedAt: Date;
  expiresAt: Date;
}

/** Validate an FX buffer is a whole basis point value within the allowed 0 to 5 percent. */
export function assertFxBufferBps(bufferBps: number): void {
  if (!Number.isInteger(bufferBps) || bufferBps < 0 || bufferBps > FX_MAX_BUFFER_BPS) {
    throw new ValidationException('The FX buffer must be between 0 and 500 basis points');
  }
}

/** The approved rate after a conservative buffer margin (FR-01.08). */
export function bufferedFxRate(rate: number, bufferBps: number): number {
  return rate * (1 + bufferBps / 10_000);
}

/**
 * Build a timestamped foreign currency display quote: convert the base amount at
 * the approved, buffered rate and stamp its 15 minute validity window (FR-01.08).
 */
export function quoteFx(params: {
  baseCurrency: Currency;
  displayCurrency: Currency;
  baseMinor: number;
  rate: number;
  bufferBps: number;
  quotedAt: Date;
}): FxQuote {
  assertFxBufferBps(params.bufferBps);
  const bufferedRate = bufferedFxRate(params.rate, params.bufferBps);
  return {
    baseCurrency: params.baseCurrency,
    displayCurrency: params.displayCurrency,
    baseMinor: params.baseMinor,
    rate: params.rate,
    bufferBps: params.bufferBps,
    bufferedRate,
    displayMinor: Math.round(params.baseMinor * bufferedRate),
    quotedAt: params.quotedAt,
    expiresAt: new Date(params.quotedAt.getTime() + FX_QUOTE_VALIDITY_MINUTES * 60_000),
  };
}

/** Whether a display quote is still within its validity window at `now` (FR-01.08). */
export function isFxQuoteValid(quote: FxQuote, now: Date): boolean {
  return now.getTime() < quote.expiresAt.getTime();
}
