import { ApiProperty } from '@nestjs/swagger';
import { Currency } from '@shared/domain/currency.enum';
import { FlexibleRateOption } from '@modules/care-plans/domain/pricing/pricing-policy';
import { BookingQuoteResult } from '../../application/dto/booking-quote.result';

/** HTTP response contract for a Flexible booking price quote (not persisted). */
export class BookingQuoteResponseDto {
  @ApiProperty()
  hours!: number;

  @ApiProperty({ enum: Currency, enumName: 'Currency' })
  currency!: Currency;

  @ApiProperty({ enum: FlexibleRateOption, enumName: 'FlexibleRateOption' })
  rateOption!: FlexibleRateOption;

  @ApiProperty()
  hourlyRateMinor!: number;

  @ApiProperty()
  subtotalMinor!: number;

  @ApiProperty()
  serviceFeeMinor!: number;

  @ApiProperty()
  totalMinor!: number;

  @ApiProperty({ description: 'The 24h option is a "from" figure the office confirms' })
  quoteRequired!: boolean;

  static fromResult(result: BookingQuoteResult): BookingQuoteResponseDto {
    const dto = new BookingQuoteResponseDto();
    dto.hours = result.hours;
    dto.currency = result.currency;
    dto.rateOption = result.rateOption;
    dto.hourlyRateMinor = result.hourlyRateMinor;
    dto.subtotalMinor = result.subtotalMinor;
    dto.serviceFeeMinor = result.serviceFeeMinor;
    dto.totalMinor = result.totalMinor;
    dto.quoteRequired = result.quoteRequired;
    return dto;
  }
}
