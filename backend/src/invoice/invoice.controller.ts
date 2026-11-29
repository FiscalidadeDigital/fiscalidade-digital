import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';

import type { Response } from 'express';
import { UserRole } from '@prisma/client';

import { InvoiceService } from './invoice.service';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { InvoiceQueryDto } from './dto/invoice-query.dto';
import { CreateAdjustmentNoteDto } from './dto/create-adjustment-note.dto';
import {
  ApplyInvoiceCreditDto,
  RegisterInvoiceReceiptDto,
  RegisterInvoiceRefundDto,
} from './dto/create-invoice-financial-movement.dto';
import { InvoiceFinancialService } from './invoice-financial.service';

const INVOICE_READ_ROLES = [
  UserRole.OWNER,
  UserRole.ADMIN,
  UserRole.ACCOUNTANT,
  UserRole.VIEWER,
];

const INVOICE_WRITE_ROLES = [
  UserRole.OWNER,
  UserRole.ADMIN,
  UserRole.ACCOUNTANT,
];

@Controller('invoice')
@UseGuards(JwtAuthGuard)
export class InvoiceController {
  constructor(
    private readonly invoiceService: InvoiceService,
    private readonly financialService?: InvoiceFinancialService,
  ) {}

  @Post()
  @Roles(...INVOICE_WRITE_ROLES)
  create(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateInvoiceDto,
  ) {
    return this.invoiceService.create(user.tenantId, dto);
  }

  @Post('pro-forma')
  @Roles(...INVOICE_WRITE_ROLES)
  createProForma(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateInvoiceDto,
  ) {
    return this.invoiceService.createProForma(user.tenantId, dto);
  }

  @Post('credit-note')
  @Roles(...INVOICE_WRITE_ROLES)
  createCreditNote(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateAdjustmentNoteDto,
  ) {
    return this.invoiceService.createCreditNote(
      user.tenantId,
      dto,
      user.userId,
    );
  }

  @Post('credit-note/validation')
  @Roles(...INVOICE_WRITE_ROLES)
  validateCreditNote(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateAdjustmentNoteDto,
  ) {
    return this.invoiceService.validateCreditNote(user.tenantId, dto);
  }

  @Post('debit-note')
  @Roles(...INVOICE_WRITE_ROLES)
  createDebitNote(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateAdjustmentNoteDto,
  ) {
    return this.invoiceService.createDebitNote(user.tenantId, dto, user.userId);
  }

  @Post('debit-note/validation')
  @Roles(...INVOICE_WRITE_ROLES)
  validateDebitNote(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateAdjustmentNoteDto,
  ) {
    return this.invoiceService.validateDebitNote(user.tenantId, dto);
  }

  @Post(':id/convert')
  @Roles(...INVOICE_WRITE_ROLES)
  convertProForma(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') id: string,
  ) {
    return this.invoiceService.convertProForma(user.tenantId, id);
  }

  @Post(':id/receipts')
  @Roles(...INVOICE_WRITE_ROLES)
  registerReceipt(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') id: string,
    @Body() dto: RegisterInvoiceReceiptDto,
  ) {
    return this.requireFinancialService().registerReceipt(
      user.tenantId,
      id,
      dto,
      user.userId,
    );
  }

  @Post(':id/refunds')
  @Roles(...INVOICE_WRITE_ROLES)
  registerRefund(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') id: string,
    @Body() dto: RegisterInvoiceRefundDto,
  ) {
    return this.requireFinancialService().registerRefund(
      user.tenantId,
      id,
      dto,
      user.userId,
    );
  }

  @Post(':id/credit-applications')
  @Roles(...INVOICE_WRITE_ROLES)
  applyCredit(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') id: string,
    @Body() dto: ApplyInvoiceCreditDto,
  ) {
    return this.requireFinancialService().applyCredit(
      user.tenantId,
      id,
      dto,
      user.userId,
    );
  }

  @Get()
  @Roles(...INVOICE_READ_ROLES)
  findAll(
    @CurrentUser() user: CurrentUserPayload,
    @Query() query: InvoiceQueryDto,
  ) {
    if (query.page !== undefined) {
      return this.invoiceService.findPage(user.tenantId, query);
    }

    return this.invoiceService.findAll(
      user.tenantId,
      query.documentType,
      query.fiscalDocumentType,
    );
  }

  @Get('dashboard/stats')
  @Roles(...INVOICE_READ_ROLES)
  getDashboardStats(@CurrentUser() user: CurrentUserPayload) {
    return this.invoiceService.getDashboardStats(user.tenantId);
  }

  @Get(':id/financial-summary')
  @Roles(...INVOICE_READ_ROLES)
  getFinancialSummary(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') id: string,
  ) {
    return this.requireFinancialService().getInvoiceFinancialSummary(
      user.tenantId,
      id,
    );
  }

  @Get(':id')
  @Roles(...INVOICE_READ_ROLES)
  findOne(@CurrentUser() user: CurrentUserPayload, @Param('id') id: string) {
    return this.invoiceService.findOne(user.tenantId, id);
  }

  @Patch(':id/pay')
  @Roles(...INVOICE_WRITE_ROLES)
  markAsPaid(@CurrentUser() user: CurrentUserPayload, @Param('id') id: string) {
    return this.invoiceService.markAsPaid(user.tenantId, id, user.userId);
  }

  @Patch(':id/cancel')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  cancel(@CurrentUser() user: CurrentUserPayload, @Param('id') id: string) {
    return this.invoiceService.cancel(user.tenantId, id, user.userId);
  }

  @Get(':id/pdf')
  @Roles(...INVOICE_READ_ROLES)
  generatePdf(
    @CurrentUser() user: CurrentUserPayload,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    return this.invoiceService.generatePdf(user.tenantId, id, res);
  }

  private requireFinancialService() {
    if (!this.financialService) {
      throw new ServiceUnavailableException(
        'O serviço financeiro não está disponível neste momento.',
      );
    }
    return this.financialService;
  }
}
