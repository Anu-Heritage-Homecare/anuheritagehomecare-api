import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsPositive } from 'class-validator';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import { FlexibleRateOption } from '@modules/care-plans/domain/pricing/pricing-policy';

/** Query contract for a Flexible booking price quote. */
export class QuoteQueryDto {
  @ApiProperty({
    enum: CarePlanType,
    enumName: 'CarePlanType',
    description: 'The plan the user selected; must be an hourly (pay as you go) plan',
  })
  @IsEnum(CarePlanType)
  planType!: CarePlanType;

  @ApiPropertyOptional({
    enum: FlexibleRateOption,
    enumName: 'FlexibleRateOption',
    default: FlexibleRateOption.StandardHourly,
    description: 'The rate option; the session options ignore hours and use their fixed length',
  })
  @IsOptional()
  @IsEnum(FlexibleRateOption)
  rateOption?: FlexibleRateOption;

  @ApiProperty({ example: 6, description: 'Chosen care hours (standard hourly option only)' })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  hours!: number;
}
