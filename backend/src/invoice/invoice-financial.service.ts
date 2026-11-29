import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InvoiceDocumentType,
  InvoiceFinancialMovementStatus,
  InvoiceFinancialMovementType,
  InvoiceFinancialPaymentMethod,
  Prisma,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

export type RegisterInvoiceReceiptInput = {
  operationId: string;
  amount: number;
  movementDate: string;
  paymentMethod: InvoiceFinancialPaymentMethod;
  reference?: string;
  reason: string;
};

export type RegisterInvoiceRefundInput = RegisterInvoiceReceiptInput;

export type ApplyInvoiceCreditInput = {
  operationId: string;
  sourceInvoiceId: string;
  amount: number;
  movementDate: string;
  reason: string;
};

type FinancialClient = Pick<PrismaService, 'invoice'>;
type FinancialTransactionClient = Pick<
  Prisma.TransactionClient,
  'invoice' | 'invoiceFinancialMovement' | 'auditLog' | '$queryRaw'
>;

const moneyRounding = Prisma.Decimal.ROUND_HALF_UP;

const financialInvoiceInclude = {
  rectificationNotes: {
    where: {
      status: { not: 'CANCELLED' },
      fiscalDocumentType: { in: ['NC', 'ND'] },
    },
    select: {
      id: true,
      invoiceNumber: true,
      fiscalDocumentType: true,
      total: true,
      totalAmount: true,
      issuedAt: true,
    },
  },
  financialMovements: {
    where: { status: InvoiceFinancialMovementStatus.CONFIRMED },
    include: {
      createdBy: {
        select: { id: true, name: true },
      },
      creditSourceInvoice: {
        select: { id: true, invoiceNumber: true },
      },
    },
  },
  creditApplications: {
    where: { status: InvoiceFinancialMovementStatus.CONFIRMED },
    include: {
      createdBy: {
        select: { id: true, name: true },
      },
      invoice: {
        select: { id: true, invoiceNumber: true },
      },
    },
  },
} satisfies Prisma.InvoiceInclude;

type FinancialInvoice = Prisma.InvoiceGetPayload<{
  include: typeof financialInvoiceInclude;
}>;

type FinancialInvoiceCalculation = {
  originalTotal: Prisma.Decimal;
  creditNotes: Prisma.Decimal;
  debitNotes: Prisma.Decimal;
  rectifiedTotal: Prisma.Decimal;
  grossReceipts: Prisma.Decimal;
  refunds: Prisma.Decimal;
  netReceipts: Prisma.Decimal;
  creditApplied: Prisma.Decimal;
  creditAppliedFromSource: Prisma.Decimal;
  accountsReceivable: Prisma.Decimal;
  availableCredit: Prisma.Decimal;
  legacySettlement: boolean;
  legacyFinancialReviewRequired: boolean;
};

type FinancialHistoryEntry = {
  id: string;
  type: InvoiceFinancialMovementType;
  status: InvoiceFinancialMovementStatus;
  amount: number;
  amountValue: string;
  movementDate: Date;
  reference: string | null;
  reason: string;
  paymentMethod: InvoiceFinancialPaymentMethod | null;
  operationId: string;
  createdAt: Date;
  createdBy: { id: string; name: string } | null;
  relatedInvoice: { id: string; invoiceNumber: string } | null;
  direction: 'INCOMING' | 'OUTGOING';
};

@Injectable()
export class InvoiceFinancialService {
  constructor(private readonly prisma: PrismaService) {}

  async getInvoiceFinancialSummary(tenantId: string, invoiceId: string) {
    const invoice = await this.loadInvoice(this.prisma, tenantId, invoiceId);
    if (!invoice) {
      throw new NotFoundException('Factura não encontrada.');
    }

    return this.presentInvoiceSummary(invoice);
  }

  async getTenantFinancialSummary(tenantId: string) {
    const invoices = await this.prisma.invoice.findMany({
      where: {
        tenantId,
        documentType: InvoiceDocumentType.NORMAL,
        OR: [{ fiscalDocumentType: 'FT' }, { fiscalDocumentType: null }],
      },
      include: financialInvoiceInclude,
    });

    const activeInvoices = invoices.filter(
      (invoice) => invoice.status !== 'CANCELLED',
    );
    const calculations = activeInvoices.map((invoice) =>
      this.calculateInvoice(invoice),
    );

    const total = (
      selector: (entry: FinancialInvoiceCalculation) => Prisma.Decimal,
    ) =>
      calculations
        .reduce((sum, entry) => sum.add(selector(entry)), new Prisma.Decimal(0))
        .toDecimalPlaces(2, moneyRounding);

    const grossBilling = total((entry) => entry.originalTotal);
    const netBilling = total((entry) => entry.rectifiedTotal);
    const grossReceipts = total((entry) => entry.grossReceipts);
    const refunds = total((entry) => entry.refunds);
    const netReceipts = total((entry) => entry.netReceipts);
    const accountsReceivable = total((entry) => entry.accountsReceivable);
    const clientCredits = total((entry) => entry.availableCredit);
    const additionalDebits = total((entry) => entry.debitNotes);
    const creditNotes = total((entry) => entry.creditNotes);
    const legacySettlements = calculations.filter(
      (entry) => entry.legacySettlement,
    ).length;
    const legacyFinancialReview = calculations.filter(
      (entry) => entry.legacyFinancialReviewRequired,
    ).length;

    return {
      totalInvoices: invoices.length,
      paidInvoices: invoices.filter((invoice) => invoice.status === 'PAID')
        .length,
      pendingInvoices: invoices.filter(
        (invoice) => invoice.status === 'PENDING',
      ).length,
      cancelledInvoices: invoices.filter(
        (invoice) => invoice.status === 'CANCELLED',
      ).length,
      grossBilling: grossBilling.toNumber(),
      grossBillingAmount: grossBilling.toFixed(2),
      netBilling: netBilling.toNumber(),
      netBillingAmount: netBilling.toFixed(2),
      grossReceipts: grossReceipts.toNumber(),
      grossReceiptsAmount: grossReceipts.toFixed(2),
      refunds: refunds.toNumber(),
      refundsAmount: refunds.toFixed(2),
      netReceipts: netReceipts.toNumber(),
      netReceiptsAmount: netReceipts.toFixed(2),
      accountsReceivable: accountsReceivable.toNumber(),
      accountsReceivableAmount: accountsReceivable.toFixed(2),
      clientCredits: clientCredits.toNumber(),
      clientCreditsAmount: clientCredits.toFixed(2),
      additionalDebits: additionalDebits.toNumber(),
      additionalDebitsAmount: additionalDebits.toFixed(2),
      creditNotes: creditNotes.toNumber(),
      creditNotesAmount: creditNotes.toFixed(2),
      commercialBalance: accountsReceivable.toNumber(),
      commercialBalanceAmount: accountsReceivable.toFixed(2),
      legacySettlements,
      legacyFinancialReview,
      // Campos de compatibilidade: estes valores passam a representar apenas
      // movimentos de caixa e saldo comercial, nunca uma nota isolada.
      revenueReceived: netReceipts.toNumber(),
      revenueReceivedAmount: netReceipts.toFixed(2),
      revenuePending: accountsReceivable.toNumber(),
      revenuePendingAmount: accountsReceivable.toFixed(2),
      totalInvoiced: netBilling.toNumber(),
      totalInvoicedAmount: netBilling.toFixed(2),
    };
  }

  async registerReceipt(
    tenantId: string,
    invoiceId: string,
    input: RegisterInvoiceReceiptInput,
    actorUserId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOperation(tx, tenantId, input.operationId);
      await this.lockInvoices(tx, tenantId, [invoiceId]);
      const existing = await this.findExistingOperation(
        tx,
        tenantId,
        input.operationId,
      );
      if (existing) {
        this.assertOperationMatches(existing, {
          invoiceId,
          type: InvoiceFinancialMovementType.RECEIPT,
        });
        return existing;
      }

      const invoice = await this.requireCommercialInvoice(
        tx,
        tenantId,
        invoiceId,
      );
      const details = this.normaliseCashInput(input);
      const summary = this.calculateInvoice(invoice);

      if (summary.legacySettlement || invoice.status === 'PAID') {
        throw new BadRequestException(
          'Esta factura já se encontra liquidada e não pode receber novo valor.',
        );
      }
      if (details.amount.greaterThan(summary.accountsReceivable)) {
        throw new BadRequestException(
          'O valor recebido não pode ultrapassar o saldo em aberto da factura.',
        );
      }

      const movement = await tx.invoiceFinancialMovement.create({
        data: {
          tenantId,
          clientId: invoice.clientId,
          invoiceId,
          type: InvoiceFinancialMovementType.RECEIPT,
          status: InvoiceFinancialMovementStatus.CONFIRMED,
          amount: details.amount,
          paymentMethod: details.paymentMethod,
          movementDate: details.movementDate,
          reference: details.reference,
          reason: details.reason,
          operationId: input.operationId,
          createdById: actorUserId ?? null,
        },
      });

      await this.reconcileInvoiceStatus(tx, tenantId, invoiceId);
      await this.writeAuditLog(tx, tenantId, actorUserId, movement, invoiceId);
      return movement;
    });
  }

  async registerRefund(
    tenantId: string,
    invoiceId: string,
    input: RegisterInvoiceRefundInput,
    actorUserId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOperation(tx, tenantId, input.operationId);
      await this.lockInvoices(tx, tenantId, [invoiceId]);
      const existing = await this.findExistingOperation(
        tx,
        tenantId,
        input.operationId,
      );
      if (existing) {
        this.assertOperationMatches(existing, {
          invoiceId,
          type: InvoiceFinancialMovementType.REFUND,
        });
        return existing;
      }

      const invoice = await this.requireCommercialInvoice(
        tx,
        tenantId,
        invoiceId,
      );
      const details = this.normaliseCashInput(input);
      const summary = this.calculateInvoice(invoice);

      if (summary.legacySettlement) {
        throw new BadRequestException(
          'Esta factura histórica não possui movimentos suficientes para autorizar um reembolso automático.',
        );
      }
      if (details.amount.greaterThan(summary.availableCredit)) {
        throw new BadRequestException(
          'O reembolso não pode ultrapassar o crédito disponível do cliente.',
        );
      }

      const movement = await tx.invoiceFinancialMovement.create({
        data: {
          tenantId,
          clientId: invoice.clientId,
          invoiceId,
          type: InvoiceFinancialMovementType.REFUND,
          status: InvoiceFinancialMovementStatus.CONFIRMED,
          amount: details.amount,
          paymentMethod: details.paymentMethod,
          movementDate: details.movementDate,
          reference: details.reference,
          reason: details.reason,
          operationId: input.operationId,
          createdById: actorUserId ?? null,
        },
      });

      await this.reconcileInvoiceStatus(tx, tenantId, invoiceId);
      await this.writeAuditLog(tx, tenantId, actorUserId, movement, invoiceId);
      return movement;
    });
  }

  async applyCredit(
    tenantId: string,
    invoiceId: string,
    input: ApplyInvoiceCreditInput,
    actorUserId?: string,
  ) {
    if (input.sourceInvoiceId === invoiceId) {
      throw new BadRequestException(
        'O crédito deve ser aplicado a uma factura diferente da factura de origem.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await this.lockOperation(tx, tenantId, input.operationId);
      await this.lockInvoices(tx, tenantId, [invoiceId, input.sourceInvoiceId]);
      const existing = await this.findExistingOperation(
        tx,
        tenantId,
        input.operationId,
      );
      if (existing) {
        this.assertOperationMatches(existing, {
          invoiceId,
          creditSourceInvoiceId: input.sourceInvoiceId,
          type: InvoiceFinancialMovementType.CREDIT_APPLICATION,
        });
        return existing;
      }

      const [targetInvoice, sourceInvoice] = await Promise.all([
        this.requireCommercialInvoice(tx, tenantId, invoiceId),
        this.requireCommercialInvoice(tx, tenantId, input.sourceInvoiceId),
      ]);
      if (targetInvoice.clientId !== sourceInvoice.clientId) {
        throw new BadRequestException(
          'O crédito só pode ser compensado em factura do mesmo cliente.',
        );
      }

      const details = this.normaliseCreditInput(input);
      const [targetSummary, sourceSummary] = [
        this.calculateInvoice(targetInvoice),
        this.calculateInvoice(sourceInvoice),
      ];
      if (sourceSummary.legacySettlement) {
        throw new BadRequestException(
          'O crédito histórico exige validação manual antes de poder ser compensado.',
        );
      }
      if (details.amount.greaterThan(sourceSummary.availableCredit)) {
        throw new BadRequestException(
          'O valor excede o crédito disponível na factura de origem.',
        );
      }
      if (details.amount.greaterThan(targetSummary.accountsReceivable)) {
        throw new BadRequestException(
          'O valor excede o saldo em aberto da factura de destino.',
        );
      }

      const movement = await tx.invoiceFinancialMovement.create({
        data: {
          tenantId,
          clientId: targetInvoice.clientId,
          invoiceId,
          creditSourceInvoiceId: sourceInvoice.id,
          type: InvoiceFinancialMovementType.CREDIT_APPLICATION,
          status: InvoiceFinancialMovementStatus.CONFIRMED,
          amount: details.amount,
          movementDate: details.movementDate,
          reason: details.reason,
          operationId: input.operationId,
          createdById: actorUserId ?? null,
        },
      });

      await this.reconcileInvoiceStatus(tx, tenantId, sourceInvoice.id);
      await this.reconcileInvoiceStatus(tx, tenantId, targetInvoice.id);
      await this.writeAuditLog(tx, tenantId, actorUserId, movement, invoiceId);
      return movement;
    });
  }

  async markAsPaidWithConfirmedReceipt(
    tenantId: string,
    invoiceId: string,
    actorUserId?: string,
  ) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, tenantId },
    });
    if (!invoice) {
      throw new NotFoundException('Factura não encontrada.');
    }
    if (invoice.status === 'PAID') {
      return null;
    }

    const summary = await this.getInvoiceFinancialSummary(tenantId, invoiceId);
    if (summary.accountsReceivable <= 0) {
      return null;
    }

    return this.registerReceipt(
      tenantId,
      invoiceId,
      {
        operationId: `confirmed-settlement:${invoiceId}`,
        amount: summary.accountsReceivable,
        movementDate: new Date().toISOString(),
        paymentMethod: InvoiceFinancialPaymentMethod.OTHER,
        reason: 'Liquidação confirmada no sistema.',
      },
      actorUserId,
    );
  }

  async reconcileInvoiceStatus(
    tx: FinancialTransactionClient,
    tenantId: string,
    invoiceId: string,
  ) {
    const invoice = await this.loadInvoice(tx, tenantId, invoiceId);
    if (!invoice || !this.isCommercialInvoice(invoice)) {
      return;
    }
    const summary = this.calculateInvoice(invoice);
    if (summary.legacySettlement) {
      return;
    }

    const nextStatus = summary.accountsReceivable.isZero() ? 'PAID' : 'PENDING';
    if (invoice.status !== nextStatus) {
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: nextStatus },
      });
    }
  }

  private async loadInvoice(
    client: FinancialClient,
    tenantId: string,
    invoiceId: string,
  ) {
    return client.invoice.findFirst({
      where: { id: invoiceId, tenantId },
      include: financialInvoiceInclude,
    });
  }

  private async requireCommercialInvoice(
    tx: FinancialTransactionClient,
    tenantId: string,
    invoiceId: string,
  ) {
    const invoice = await this.loadInvoice(tx, tenantId, invoiceId);
    if (!invoice) {
      throw new NotFoundException('Factura não encontrada.');
    }
    if (!this.isCommercialInvoice(invoice)) {
      throw new BadRequestException(
        'Este movimento só pode ser registado numa factura emitida.',
      );
    }
    if (invoice.status === 'CANCELLED') {
      throw new BadRequestException(
        'Não é possível registar movimentos numa factura cancelada.',
      );
    }
    return invoice;
  }

  private isCommercialInvoice(invoice: FinancialInvoice) {
    return (
      invoice.documentType === InvoiceDocumentType.NORMAL &&
      (invoice.fiscalDocumentType === 'FT' ||
        invoice.fiscalDocumentType === null)
    );
  }

  private calculateInvoice(
    invoice: FinancialInvoice,
  ): FinancialInvoiceCalculation {
    const originalTotal = this.money(invoice.totalAmount, invoice.total);
    const creditNotes = this.sum(
      invoice.rectificationNotes
        .filter((note) => note.fiscalDocumentType === 'NC')
        .map((note) => this.money(note.totalAmount, note.total)),
    );
    const debitNotes = this.sum(
      invoice.rectificationNotes
        .filter((note) => note.fiscalDocumentType === 'ND')
        .map((note) => this.money(note.totalAmount, note.total)),
    );
    const rectifiedTotal = this.nonNegative(
      originalTotal.sub(creditNotes).add(debitNotes),
    );

    const grossReceipts = this.sum(
      invoice.financialMovements
        .filter(
          (movement) => movement.type === InvoiceFinancialMovementType.RECEIPT,
        )
        .map((movement) => movement.amount),
    );
    const refunds = this.sum(
      invoice.financialMovements
        .filter(
          (movement) => movement.type === InvoiceFinancialMovementType.REFUND,
        )
        .map((movement) => movement.amount),
    );
    const creditApplied = this.sum(
      invoice.financialMovements
        .filter(
          (movement) =>
            movement.type === InvoiceFinancialMovementType.CREDIT_APPLICATION,
        )
        .map((movement) => movement.amount),
    );
    const creditAppliedFromSource = this.sum(
      invoice.creditApplications.map((movement) => movement.amount),
    );
    const netReceipts = grossReceipts
      .sub(refunds)
      .toDecimalPlaces(2, moneyRounding);
    const hasFinancialMovement =
      invoice.financialMovements.length > 0 ||
      invoice.creditApplications.length > 0;
    const legacySettlement = invoice.status === 'PAID' && !hasFinancialMovement;
    const accountsReceivable = legacySettlement
      ? new Prisma.Decimal(0)
      : this.nonNegative(rectifiedTotal.sub(netReceipts).sub(creditApplied));
    const availableCredit = legacySettlement
      ? new Prisma.Decimal(0)
      : this.nonNegative(
          netReceipts.sub(rectifiedTotal).sub(creditAppliedFromSource),
        );

    return {
      originalTotal,
      creditNotes,
      debitNotes,
      rectifiedTotal,
      grossReceipts,
      refunds,
      netReceipts,
      creditApplied,
      creditAppliedFromSource,
      accountsReceivable,
      availableCredit,
      legacySettlement,
      legacyFinancialReviewRequired:
        legacySettlement && !rectifiedTotal.equals(originalTotal),
    };
  }

  private presentInvoiceSummary(invoice: FinancialInvoice) {
    const summary = this.calculateInvoice(invoice);
    const history: FinancialHistoryEntry[] = [
      ...invoice.financialMovements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        status: movement.status,
        amount: movement.amount.toNumber(),
        amountValue: movement.amount.toFixed(2),
        movementDate: movement.movementDate,
        reference: movement.reference,
        reason: movement.reason,
        paymentMethod: movement.paymentMethod,
        operationId: movement.operationId,
        createdAt: movement.createdAt,
        createdBy: movement.createdBy,
        relatedInvoice: movement.creditSourceInvoice,
        direction: 'INCOMING' as const,
      })),
      ...invoice.creditApplications.map((movement) => ({
        id: movement.id,
        type: movement.type,
        status: movement.status,
        amount: movement.amount.toNumber(),
        amountValue: movement.amount.toFixed(2),
        movementDate: movement.movementDate,
        reference: movement.reference,
        reason: movement.reason,
        paymentMethod: movement.paymentMethod,
        operationId: movement.operationId,
        createdAt: movement.createdAt,
        createdBy: movement.createdBy,
        relatedInvoice: movement.invoice,
        direction: 'OUTGOING' as const,
      })),
    ].sort(
      (left, right) =>
        right.movementDate.getTime() - left.movementDate.getTime(),
    );

    return {
      originalTotal: summary.originalTotal.toNumber(),
      originalTotalAmount: summary.originalTotal.toFixed(2),
      creditNotes: summary.creditNotes.toNumber(),
      creditNotesAmount: summary.creditNotes.toFixed(2),
      additionalDebits: summary.debitNotes.toNumber(),
      additionalDebitsAmount: summary.debitNotes.toFixed(2),
      rectifiedTotal: summary.rectifiedTotal.toNumber(),
      rectifiedTotalAmount: summary.rectifiedTotal.toFixed(2),
      grossReceipts: summary.grossReceipts.toNumber(),
      grossReceiptsAmount: summary.grossReceipts.toFixed(2),
      refunds: summary.refunds.toNumber(),
      refundsAmount: summary.refunds.toFixed(2),
      netReceipts: summary.netReceipts.toNumber(),
      netReceiptsAmount: summary.netReceipts.toFixed(2),
      creditApplied: summary.creditApplied.toNumber(),
      creditAppliedAmount: summary.creditApplied.toFixed(2),
      availableCredit: summary.availableCredit.toNumber(),
      availableCreditAmount: summary.availableCredit.toFixed(2),
      accountsReceivable: summary.accountsReceivable.toNumber(),
      accountsReceivableAmount: summary.accountsReceivable.toFixed(2),
      commercialBalance: summary.accountsReceivable.toNumber(),
      commercialBalanceAmount: summary.accountsReceivable.toFixed(2),
      legacySettlement: summary.legacySettlement,
      legacyFinancialReviewRequired: summary.legacyFinancialReviewRequired,
      history,
    };
  }

  private normaliseCashInput(input: RegisterInvoiceReceiptInput) {
    const common = this.normaliseCommonInput(input);
    if (!input.paymentMethod) {
      throw new BadRequestException('Indique o meio de pagamento confirmado.');
    }
    return { ...common, paymentMethod: input.paymentMethod };
  }

  private normaliseCreditInput(input: ApplyInvoiceCreditInput) {
    return this.normaliseCommonInput(input);
  }

  private normaliseCommonInput(input: {
    amount: number;
    movementDate: string;
    reason: string;
    reference?: string;
  }) {
    const amount = this.money(input.amount);
    if (!amount.greaterThan(0)) {
      throw new BadRequestException(
        'O valor do movimento deve ser superior a zero.',
      );
    }
    const movementDate = new Date(input.movementDate);
    if (Number.isNaN(movementDate.getTime())) {
      throw new BadRequestException(
        'Indique uma data válida para o movimento.',
      );
    }
    if (movementDate.getTime() > Date.now()) {
      throw new BadRequestException(
        'A data do movimento não pode estar no futuro.',
      );
    }
    const reason = input.reason?.trim();
    if (!reason) {
      throw new BadRequestException('Indique o motivo do movimento.');
    }
    return {
      amount,
      movementDate,
      reason,
      reference: input.reference?.trim() || null,
    };
  }

  private async lockInvoices(
    tx: FinancialTransactionClient,
    tenantId: string,
    invoiceIds: string[],
  ) {
    await this.lockKeys(
      tx,
      [...new Set(invoiceIds)]
        .sort()
        .map((invoiceId) => `${tenantId}:invoice-financial:${invoiceId}`),
    );
  }

  private async lockOperation(
    tx: FinancialTransactionClient,
    tenantId: string,
    operationId: string,
  ) {
    await this.lockKeys(tx, [
      `${tenantId}:invoice-financial-operation:${operationId}`,
    ]);
  }

  private async lockKeys(tx: FinancialTransactionClient, lockKeys: string[]) {
    for (const lockKey of lockKeys) {
      await tx.$queryRaw`
        SELECT pg_advisory_xact_lock(
          hashtextextended(${lockKey}, 0)
        )::text AS lock
      `;
    }
  }

  private async findExistingOperation(
    tx: FinancialTransactionClient,
    tenantId: string,
    operationId: string,
  ) {
    return tx.invoiceFinancialMovement.findFirst({
      where: { tenantId, operationId },
    });
  }

  private assertOperationMatches(
    movement: {
      invoiceId: string;
      creditSourceInvoiceId: string | null;
      type: InvoiceFinancialMovementType;
    },
    expected: {
      invoiceId: string;
      creditSourceInvoiceId?: string;
      type: InvoiceFinancialMovementType;
    },
  ) {
    if (
      movement.invoiceId !== expected.invoiceId ||
      movement.type !== expected.type ||
      movement.creditSourceInvoiceId !==
        (expected.creditSourceInvoiceId ?? null)
    ) {
      throw new ConflictException(
        'Esta operação já foi utilizada para outro movimento financeiro.',
      );
    }
  }

  private async writeAuditLog(
    tx: FinancialTransactionClient,
    tenantId: string,
    actorUserId: string | undefined,
    movement: {
      id: string;
      type: InvoiceFinancialMovementType;
      amount: Prisma.Decimal;
      operationId: string;
      creditSourceInvoiceId?: string | null;
    },
    invoiceId: string,
  ) {
    await tx.auditLog.create({
      data: {
        tenantId,
        userId: actorUserId ?? null,
        action: 'INVOICE_FINANCIAL_MOVEMENT_RECORDED',
        entity: 'InvoiceFinancialMovement',
        entityId: movement.id,
        newData: {
          invoiceId,
          creditSourceInvoiceId: movement.creditSourceInvoiceId ?? null,
          type: movement.type,
          amount: movement.amount.toFixed(2),
          operationId: movement.operationId,
        },
      },
    });
  }

  private money(
    value: Prisma.Decimal | number | null | undefined,
    fallback = 0,
  ) {
    const candidate = value ?? fallback;
    return new Prisma.Decimal(candidate).toDecimalPlaces(2, moneyRounding);
  }

  private sum(values: Prisma.Decimal[]) {
    return values
      .reduce((sum, value) => sum.add(value), new Prisma.Decimal(0))
      .toDecimalPlaces(2, moneyRounding);
  }

  private nonNegative(value: Prisma.Decimal) {
    return value.isNegative()
      ? new Prisma.Decimal(0)
      : value.toDecimalPlaces(2, moneyRounding);
  }
}
