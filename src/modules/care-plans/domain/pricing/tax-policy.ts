/**
 * A tax inclusive service line to itemise (FR-01.08). Customer pricing is tax
 * inclusive, so `grossMinor` already contains any applicable tax; `rateBps` is the
 * rate configured for this service (0 when none is configured: no blanket VAT).
 */
export interface TaxLineInput {
  reference: string;
  grossMinor: number;
  rateBps: number;
}

/** The applicable tax extracted from one inclusive service line. */
export interface TaxLineResult {
  reference: string;
  grossMinor: number;
  rateBps: number;
  /** The tax contained within the inclusive gross. */
  taxMinor: number;
  /** The gross less the contained tax. */
  netMinor: number;
}

/** The itemised tax breakdown of a set of inclusive service lines. */
export interface TaxBreakdown {
  lines: TaxLineResult[];
  grossMinor: number;
  taxMinor: number;
  netMinor: number;
}

/**
 * The tax contained within a tax inclusive amount at a rate (FR-01.08). Prices are
 * quoted tax inclusive, so the tax is extracted, not added: for a gross G at rate r
 * basis points the tax is G * r / (10000 + r). A zero or negative rate yields no
 * tax, so an unconfigured service is never taxed (no blanket VAT assumption).
 */
export function inclusiveTaxMinor(grossMinor: number, rateBps: number): number {
  if (rateBps <= 0) {
    return 0;
  }
  return Math.round((grossMinor * rateBps) / (10_000 + rateBps));
}

/**
 * Itemise the applicable tax across tax inclusive service lines, each at its own
 * configured service rate (FR-01.08). Returns per line tax and net plus the totals.
 */
export function itemiseTax(lines: TaxLineInput[]): TaxBreakdown {
  const resultLines: TaxLineResult[] = lines.map((line) => {
    const taxMinor = inclusiveTaxMinor(line.grossMinor, line.rateBps);
    return {
      reference: line.reference,
      grossMinor: line.grossMinor,
      rateBps: line.rateBps,
      taxMinor,
      netMinor: line.grossMinor - taxMinor,
    };
  });
  const grossMinor = resultLines.reduce((sum, line) => sum + line.grossMinor, 0);
  const taxMinor = resultLines.reduce((sum, line) => sum + line.taxMinor, 0);
  return { lines: resultLines, grossMinor, taxMinor, netMinor: grossMinor - taxMinor };
}
