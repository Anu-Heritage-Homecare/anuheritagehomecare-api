import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsPositive } from 'class-validator';
import { CarePlanType } from '@modules/care-plans/domain/care-plan-type.enum';

/** Query contract for a monthly subscription price quote. */
export class SubscriptionQuoteQueryDto {
  @ApiProperty({
    enum: CarePlanType,
    enumName: 'CarePlanType',
    description: 'The monthly plan the user selected (Standard, Premium or Live in)',
  })
  @IsEnum(CarePlanType)
  planType!: CarePlanType;

  @ApiProperty({ example: 100, description: 'Contracted care hours for the month' })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  contractedHours!: number;
}
