import { Currency } from '@shared/domain/currency.enum';
import { FlexibleRateOption } from '@modules/care-plans/domain/pricing/pricing-policy';
import { BookingPrice } from '../../domain/value-objects/booking-price.vo';

/** The server computed price breakdown shown on the booking summary screen. */
export interface BookingQuoteResult {
  hours: number;
  currency: Currency;
  rateOption: FlexibleRateOption;
  hourlyRateMinor: number;
  subtotalMinor: number;
  serviceFeeMinor: number;
  totalMinor: number;
  /** True when the figure is indicative and the office must confirm (24h cover). */
  quoteRequired: boolean;
}

export function toBookingQuoteResult(
  price: BookingPrice,
  rateOption: FlexibleRateOption,
): BookingQuoteResult {
  return {
    hours: price.hours,
    currency: price.currency,
    rateOption,
    hourlyRateMinor: price.hourlyRate.amountMinor,
    subtotalMinor: price.subtotal.amountMinor,
    serviceFeeMinor: price.serviceFee.amountMinor,
    totalMinor: price.total.amountMinor,
    quoteRequired: false,
  };
}
