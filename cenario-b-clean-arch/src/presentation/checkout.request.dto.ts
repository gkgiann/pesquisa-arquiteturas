import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class CheckoutItemRequestDto {
  @IsString()
  @IsNotEmpty()
  productId: string;

  @IsInt()
  @Min(1)
  quantity: number;
}

export class PaymentDataRequestDto {
  @IsString()
  @IsNotEmpty()
  cardNumber: string;
}

export class CheckoutRequestDto {
  @IsString()
  @IsNotEmpty()
  customerId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemRequestDto)
  items: CheckoutItemRequestDto[];

  @IsOptional()
  @IsString()
  couponCode?: string;

  @IsDefined()
  @ValidateNested()
  @Type(() => PaymentDataRequestDto)
  paymentData: PaymentDataRequestDto;
}
