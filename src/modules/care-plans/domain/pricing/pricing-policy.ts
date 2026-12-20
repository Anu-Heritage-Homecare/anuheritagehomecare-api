import { CarePlanType } from '../care-plan-type.enum';

/**
 * One marginal discount band. `throughHours` is the inclusive upper bound of
 * contracted hours this band covers; the top band uses positive infinity. The
 * discount is marginal: only the hours that fall inside a band earn that band's
 * rate, never the hours already priced in earlier bands.
 */
export interface DiscountBand {
  throughHours: number;
  bps: number;
}

/** A Premium monthly management fee tier, keyed by contracted hours. */
export interface ManagementFeeBand {
  minHours: number;
  /** Inclusive upper bound; null for the open ended top tier. */
  maxHours: number | null;
  feeMinor: number;
}

/** The named Flexible rate options a family can book (FR-01.02). */
export enum FlexibleRateOption {
  /** Daytime hours at the hourly rate, floored at the one hour minimum. */
  StandardHourly = 'STANDARD_HOURLY',
  /** Overnight sleep in cover: a fixed length session at a reduced rate. */
  SleepIn = 'SLEEP_IN',
  /** Active overnight cover: a fixed length session at the active rate. */
  ActiveOvernight = 'ACTIVE_OVERNIGHT',
  /** Continuous 24h rotating cover: a "from" figure the office confirms. */
  Continuous24h = 'CONTINUOUS_24H',
}

/** A fixed length Flexible session priced as one all in figure. */
export interface FixedFlexibleRate {
  /** The fixed session length in hours. */
  hours: number;
  /** The all in price for the session. */
  priceMinor: number;
  /** True when the figure is indicative ("from") and the office must confirm. */
  quoteRequired: boolean;
}

/**
 * The configurable pricing inputs for one currency. Every figure the client
 * supplied is provisional, so this is a plain data shape the caller provides,
 * never a constant baked into the maths: the engine stays pure and the numbers
 * live in one place that can move to effective dated database configuration.
 */
export interface HourlyPricingConfig {
  hourlyRateMinor: number;
  /** Floor charged for a single short Flexible booking. */
  oneHourMinimumMinor: number;
  /** Marginal hourly discount schedule (Standard and Premium only), ascending. */
  discountBands: DiscountBand[];
  /** Premium monthly management fee by contracted hours tier. */
  premiumManagementFeeBands: ManagementFeeBand[];
  /** Below this many contracted hours a Premium plan needs a manual quote. */
  premiumMinimumHours: number;
  /** Overnight sleep in rate card entry. */
  sleepIn: FixedFlexibleRate;
  /** Active overnight rate card entry. */
  activeOvernight: FixedFlexibleRate;
  /** Continuous 24h rotating cover rate card entry (quoted). */
  continuous24h: FixedFlexibleRate;
}

/** The server computed price of one Flexible booking (FR-01.02). */
export interface FlexiblePriceBreakdown {
  rateOption: FlexibleRateOption;
  /** The billed hours: the chosen hours, or the fixed length of a session option. */
  hours: number;
  subtotalMinor: number;
  /** True when the figure is indicative and the office must confirm (24h cover). */
  quoteRequired: boolean;
}

/** The full server computed price breakdown of a monthly subscription. */
export interface SubscriptionPriceBreakdown {
  contractedHours: number;
  hourlyRateMinor: number;
  /** Contracted hours times the hourly rate, before any discount. */
  grossHoursMinor: number;
  /** The marginal discount earned across the hour bands. */
  discountMinor: number;
  /** Gross hours less the discount. */
  netHoursMinor: number;
  /** The Premium management fee (zero for Standard). */
  managementFeeMinor: number;
  /** Net hours plus the management fee; indicative only when quoteRequired. */
  totalMinor: number;
  /** True when the office must quote manually (Premium below the minimum, Live in). */
  quoteRequired: boolean;
}

/**
 * The marginal discount across the hour bands. Each band discounts only the
 * hours that fall inside it, rounded to the nearest minor unit per band, so the
 * early hours never lose their lower rate when later hours cross a threshold.
 */
export function marginalDiscountMinor(
  hours: number,
  hourlyRateMinor: number,
  bands: DiscountBand[],
): number {
  let remaining = hours;
  let previousThrough = 0;
  let discount = 0;
  for (const band of bands) {
    if (remaining <= 0) {
      break;
    }
    const bandCapacity = band.throughHours - previousThrough;
    const bandHours = Math.min(remaining, bandCapacity);
    discount += Math.round((bandHours * hourlyRateMinor * band.bps) / 10_000);
    remaining -= bandHours;
    previousThrough = band.throughHours;
  }
  return discount;
}

/** The Premium management fee for a contracted hours count, or null below the lowest tier. */
export function premiumManagementFeeMinor(
  hours: number,
  bands: ManagementFeeBand[],
): number | null {
  const band = bands.find(
    (tier) => hours >= tier.minHours && (tier.maxHours === null || hours <= tier.maxHours),
  );
  return band === undefined ? null : band.feeMinor;
}

/**
 * The subtotal of a Flexible pay as you go booking: the hours at the hourly
 * rate, floored at the one hour minimum so a single short visit is never billed
 * below the minimum. Flexible earns no marginal discount by design.
 */
export function flexibleSubtotalMinor(hours: number, config: HourlyPricingConfig): number {
  return Math.max(hours * config.hourlyRateMinor, config.oneHourMinimumMinor);
}

/**
 * Price one Flexible booking by its chosen rate option. Standard hourly bills the
 * chosen hours at the hourly rate (floored at the one hour minimum); the sleep in,
 * active overnight and 24h options are fixed length sessions billed at their all in
 * figure. The 24h figure is a "from" price, so its breakdown is flagged
 * `quoteRequired` for the office to confirm before the booking is taken.
 */
export function priceFlexibleBooking(
  option: FlexibleRateOption,
  hours: number,
  config: HourlyPricingConfig,
): FlexiblePriceBreakdown {
  if (option === FlexibleRateOption.StandardHourly) {
    return {
      rateOption: option,
      hours,
      subtotalMinor: flexibleSubtotalMinor(hours, config),
      quoteRequired: false,
    };
  }
  const rate = fixedRateFor(option, config);
  return {
    rateOption: option,
    hours: rate.hours,
    subtotalMinor: rate.priceMinor,
    quoteRequired: rate.quoteRequired,
  };
}

function fixedRateFor(
  option: Exclude<FlexibleRateOption, FlexibleRateOption.StandardHourly>,
  config: HourlyPricingConfig,
): FixedFlexibleRate {
  switch (option) {
    case FlexibleRateOption.SleepIn:
      return config.sleepIn;
    case FlexibleRateOption.ActiveOvernight:
      return config.activeOvernight;
    case FlexibleRateOption.Continuous24h:
      return config.continuous24h;
  }
}

/**
 * Price a Standard or Premium monthly subscription by its contracted hours:
 * gross hours, the marginal discount, and (Premium only) the management fee tier.
 * A Premium plan below the minimum contracted hours is flagged for a manual
 * quote rather than being priced automatically.
 */
export function priceMonthlySubscription(
  planType: CarePlanType.StandardMonthly | CarePlanType.Premium,
  hours: number,
  config: HourlyPricingConfig,
): SubscriptionPriceBreakdown {
  const grossHoursMinor = hours * config.hourlyRateMinor;
  const discountMinor = marginalDiscountMinor(hours, config.hourlyRateMinor, config.discountBands);
  const netHoursMinor = grossHoursMinor - discountMinor;

  if (planType === CarePlanType.StandardMonthly) {
    return {
      contractedHours: hours,
      hourlyRateMinor: config.hourlyRateMinor,
      grossHoursMinor,
      discountMinor,
      netHoursMinor,
      managementFeeMinor: 0,
      totalMinor: netHoursMinor,
      quoteRequired: false,
    };
  }

  const fee = premiumManagementFeeMinor(hours, config.premiumManagementFeeBands);
  const quoteRequired = hours < config.premiumMinimumHours || fee === null;
  const managementFeeMinor = fee ?? 0;
  return {
    contractedHours: hours,
    hourlyRateMinor: config.hourlyRateMinor,
    grossHoursMinor,
    discountMinor,
    netHoursMinor,
    managementFeeMinor,
    totalMinor: netHoursMinor + managementFeeMinor,
    quoteRequired,
  };
}
