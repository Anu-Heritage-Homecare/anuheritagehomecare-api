import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';
import { FlexibleRateOption } from '@modules/care-plans/domain/pricing/pricing-policy';

/** Request contract to create a Flexible hourly booking. */
export class CreateBookingRequestDto {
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

  @ApiProperty({ format: 'uuid', description: 'The care recipient to book care for' })
  @IsUUID('4')
  careRecipientId!: string;

  @ApiProperty({ example: 6, minimum: 3, maximum: 24, description: 'Hours per booking' })
  @IsInt()
  @Min(3)
  @Max(24)
  hours!: number;

  @ApiProperty({ example: '2026-07-28', description: 'Service date as an ISO calendar date' })
  @IsDateString()
  serviceDate!: string;

  @ApiProperty({ example: '09:00', description: 'Start time on the hour in HH:mm 24 hour format' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'startTime must be HH:mm' })
  startTime!: string;
}
