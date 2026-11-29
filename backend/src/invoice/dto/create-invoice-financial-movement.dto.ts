import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { InvoiceFinancialPaymentMethod } from '@prisma/client';

class InvoiceFinancialMovementBaseDto {
  @IsUUID()
  operationId: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000_000_000)
  amount: number;

  @IsDateString()
  movementDate: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;
}

export class RegisterInvoiceReceiptDto extends InvoiceFinancialMovementBaseDto {
  @IsEnum(InvoiceFinancialPaymentMethod)
  paymentMethod: InvoiceFinancialPaymentMethod;
}

export class RegisterInvoiceRefundDto extends InvoiceFinancialMovementBaseDto {
  @IsEnum(InvoiceFinancialPaymentMethod)
  paymentMethod: InvoiceFinancialPaymentMethod;
}

export class ApplyInvoiceCreditDto extends InvoiceFinancialMovementBaseDto {
  @IsUUID()
  sourceInvoiceId: string;
}
