import { ApiProperty } from '@nestjs/swagger';
import { Currency } from '@shared/domain/currency.enum';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import { SubscriptionQuoteResult } from '../../application/dto/subscription-quote.result';

/** HTTP response contract for a monthly subscription price quote (not persisted). */
export class SubscriptionQuoteResponseDto {
  @ApiProperty({ enum: CarePlanType, enumName: 'CarePlanType' })
  planType!: CarePlanType;

  @ApiProperty({ enum: Currency, enumName: 'Currency' })
  currency!: Currency;

  @ApiProperty()
  contractedHours!: number;

  @ApiProperty()
  hourlyRateMinor!: number;

  @ApiProperty()
  grossHoursMinor!: number;

  @ApiProperty()
  discountMinor!: number;

  @ApiProperty()
  netHoursMinor!: number;

  @ApiProperty()
  managementFeeMinor!: number;

  @ApiProperty()
  totalMinor!: number;

  @ApiProperty({
    description: 'True when the office must quote manually (Premium under the minimum, Live in)',
  })
  quoteRequired!: boolean;

  static fromResult(result: SubscriptionQuoteResult): SubscriptionQuoteResponseDto {
    const dto = new SubscriptionQuoteResponseDto();
    dto.planType = result.planType;
    dto.currency = result.currency;
    dto.contractedHours = result.contractedHours;
    dto.hourlyRateMinor = result.hourlyRateMinor;
    dto.grossHoursMinor = result.grossHoursMinor;
    dto.discountMinor = result.discountMinor;
    dto.netHoursMinor = result.netHoursMinor;
    dto.managementFeeMinor = result.managementFeeMinor;
    dto.totalMinor = result.totalMinor;
    dto.quoteRequired = result.quoteRequired;
    return dto;
  }
}
