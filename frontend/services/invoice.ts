import { getSafeErrorMessage } from '@/lib/safe-error';
import {
  invoicePageNeedsRecovery,
  recoverInvoicePage,
} from '@/lib/invoice-list-recovery';

import api from './api';
import type { ElectronicOperationType, ProductUnit } from './product';

export type InvoiceItemInput = {
  productId?: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  unit?: ProductUnit;
  electronicOperationType?: ElectronicOperationType;
};

export type CreateInvoiceInput = {
  clientId: string;
  dueDate?: string;
  notes?: string;
  items: InvoiceItemInput[];
};

export type InvoiceStatus = 'PENDING' | 'PAID' | 'CANCELLED';
export type InvoiceDocumentType = 'NORMAL' | 'PRO_FORMA';
export type FiscalDocumentType = 'FT' | 'NC' | 'ND';
export type InvoiceFinancialMovementType =
  | 'RECEIPT'
  | 'REFUND'
  | 'CREDIT_APPLICATION';
export type InvoiceFinancialPaymentMethod =
  | 'BANK_TRANSFER'
  | 'MULTICAIXA_TPA'
  | 'CASH'
  | 'OTHER';

export type InvoiceFinancialHistoryEntry = {
  id: string;
  type: InvoiceFinancialMovementType;
  status: 'CONFIRMED' | 'CANCELLED';
  amount: number;
  amountValue: string;
  movementDate: string;
  reference: string | null;
  reason: string;
  paymentMethod: InvoiceFinancialPaymentMethod | null;
  operationId: string;
  createdAt: string;
  createdBy: { id: string; name: string } | null;
  relatedInvoice: { id: string; invoiceNumber: string } | null;
  direction: 'INCOMING' | 'OUTGOING';
};

export type InvoiceFinancialSummary = {
  originalTotal: number;
  originalTotalAmount: string;
  creditNotes: number;
  creditNotesAmount: string;
  additionalDebits: number;
  additionalDebitsAmount: string;
  rectifiedTotal: number;
  rectifiedTotalAmount: string;
  grossReceipts: number;
  grossReceiptsAmount: string;
  refunds: number;
  refundsAmount: string;
  netReceipts: number;
  netReceiptsAmount: string;
  creditApplied: number;
  creditAppliedAmount: string;
  availableCredit: number;
  availableCreditAmount: string;
  accountsReceivable: number;
  accountsReceivableAmount: string;
  commercialBalance: number;
  commercialBalanceAmount: string;
  legacySettlement: boolean;
  legacyFinancialReviewRequired: boolean;
  history: InvoiceFinancialHistoryEntry[];
};

export type RegisterInvoiceCashMovementInput = {
  operationId: string;
  amount: number;
  movementDate: string;
  paymentMethod: InvoiceFinancialPaymentMethod;
  reference?: string;
  reason: string;
};

export type ApplyInvoiceCreditInput = {
  operationId: string;
  sourceInvoiceId: string;
  amount: number;
  movementDate: string;
  reason: string;
};

export type CreateAdjustmentNoteInput = {
  operationId: string;
  sourceInvoiceId: string;
  reason: string;
  items: Array<{
    sourceInvoiceItemId: string;
    quantity: number;
    unitPrice?: number;
  }>;
};

export type AdjustmentValidation = {
  status: 'VALIDATED' | 'RECOVERY_REQUIRED' | 'REVIEW_REQUIRED';
  canCreate: boolean;
  message: string;
  checks: Array<{
    label: string;
    passed: boolean;
  }>;
};

export type Invoice = {
  id: string;
  tenantId: string;
  clientId: string;
  invoiceNumber: string;
  subtotal: number;
  subtotalAmount?: string | null;
  iva: number;
  ivaAmount?: string | null;
  withholdingTax: number;
  withholdingTaxAmount?: string | null;
  total: number;
  totalAmount?: string | null;
  taxRuleVersion?: string | null;
  taxCalculationStatus?: string;
  documentType: InvoiceDocumentType;
  fiscalDocumentType?: FiscalDocumentType | null;
  rectifiesInvoiceId?: string | null;
  rectifiedInvoice?: {
    id: string;
    invoiceNumber: string;
    fiscalDocumentType?: FiscalDocumentType | null;
  } | null;
  rectificationNotes?: Array<{
    id: string;
    invoiceNumber: string;
    fiscalDocumentType?: FiscalDocumentType | null;
    status: InvoiceStatus;
    total: number;
    totalAmount?: string | null;
    issuedAt: string;
    notes?: string | null;
    adjustmentValidationStatus?: string | null;
    adjustmentValidatedAt?: string | null;
  }>;
  sourceProFormaId?: string | null;
  convertedInvoice?: { id: string; invoiceNumber: string } | null;
  financialSummary?: InvoiceFinancialSummary | null;
  status: InvoiceStatus;
  notes: string | null;
  createdAt: string;
  dueDate: string | null;
  issuedAt: string;
  client: {
    id: string;
    name: string;
    nif: string | null;
    email: string | null;
    phone: string | null;
  };
  items: Array<{
    id: string;
    productId: string | null;
    productName: string;
    quantity: number;
    quantityAmount?: string | null;
    unitPrice: number;
    unitPriceAmount?: string | null;
    total: number;
    totalAmount?: string | null;
    unit: ProductUnit;
    taxRate?: string | null;
    electronicOperationType?: ElectronicOperationType | null;
    sourceInvoiceItemId?: string | null;
  }>;
};

export type InvoiceDashboardStats = {
  totalInvoices: number;
  paidInvoices: number;
  pendingInvoices: number;
  cancelledInvoices: number;
  revenueReceived: number;
  revenueReceivedAmount?: string;
  revenuePending: number;
  revenuePendingAmount?: string;
  totalInvoiced: number;
  totalInvoicedAmount?: string;
  grossBilling?: number;
  grossBillingAmount?: string;
  netBilling?: number;
  netBillingAmount?: string;
  grossReceipts?: number;
  grossReceiptsAmount?: string;
  refunds?: number;
  refundsAmount?: string;
  netReceipts?: number;
  netReceiptsAmount?: string;
  accountsReceivable?: number;
  accountsReceivableAmount?: string;
  clientCredits?: number;
  clientCreditsAmount?: string;
  additionalDebits?: number;
  additionalDebitsAmount?: string;
};

export type InvoicePage = {
  data: Invoice[];
  summary: {
    total: number;
    pending: number;
    paid: number;
    cancelled: number;
    totalInvoiced: number;
    totalInvoicedAmount?: string;
    ivaInvoiced: number;
    ivaInvoicedAmount?: string;
  };
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

export async function createInvoice(
  data: CreateInvoiceInput,
): Promise<Invoice> {
  const response = await api.post<Invoice>('/invoice', data);
  return response.data;
}

export async function createProForma(
  data: CreateInvoiceInput,
): Promise<Invoice> {
  const response = await api.post<Invoice>('/invoice/pro-forma', data);
  return response.data;
}

export async function createCreditNote(
  data: CreateAdjustmentNoteInput,
): Promise<Invoice> {
  const response = await api.post<Invoice>('/invoice/credit-note', data);
  return response.data;
}

export async function validateCreditNote(
  data: CreateAdjustmentNoteInput,
): Promise<AdjustmentValidation> {
  const response = await api.post<AdjustmentValidation>(
    '/invoice/credit-note/validation',
    data,
  );
  return response.data;
}

export async function createDebitNote(
  data: CreateAdjustmentNoteInput,
): Promise<Invoice> {
  const response = await api.post<Invoice>('/invoice/debit-note', data);
  return response.data;
}

export async function validateDebitNote(
  data: CreateAdjustmentNoteInput,
): Promise<AdjustmentValidation> {
  const response = await api.post<AdjustmentValidation>(
    '/invoice/debit-note/validation',
    data,
  );
  return response.data;
}

export async function getInvoices(): Promise<Invoice[]> {
  const response = await api.get<Invoice[]>('/invoice');
  return response.data;
}

export async function getInvoicePage(query: {
  documentType?: InvoiceDocumentType;
  fiscalDocumentType?: FiscalDocumentType;
  search?: string;
  status?: InvoiceStatus | '';
  page: number;
  pageSize?: number;
  sortBy?: 'issuedAt' | 'invoiceNumber' | 'total';
  sortDirection?: 'asc' | 'desc';
}): Promise<InvoicePage> {
  const response = await api.get<InvoicePage>('/invoice', {
    params: Object.fromEntries(
      Object.entries(query).filter(
        ([, value]) => value !== '' && value !== undefined,
      ),
    ),
  });
  const page = response.data;

  if (!invoicePageNeedsRecovery(page)) return page;

  try {
    const collection = await api.get<Invoice[]>('/invoice', {
      params: Object.fromEntries(
        Object.entries({
          documentType: query.documentType,
          fiscalDocumentType: query.fiscalDocumentType,
        }).filter(([, value]) => value !== undefined),
      ),
    });
    return recoverInvoicePage(page, collection.data, query);
  } catch {
    return page;
  }
}

export async function convertProForma(id: string): Promise<Invoice> {
  const response = await api.post<Invoice>(`/invoice/${id}/convert`);
  return response.data;
}

export async function getInvoice(id: string): Promise<Invoice> {
  const response = await api.get<Invoice>(`/invoice/${id}`);
  return response.data;
}

export async function markInvoicePaid(id: string): Promise<Invoice> {
  const response = await api.patch<Invoice>(`/invoice/${id}/pay`);
  return response.data;
}

export async function registerInvoiceReceipt(
  id: string,
  data: RegisterInvoiceCashMovementInput,
) {
  const response = await api.post(`/invoice/${id}/receipts`, data);
  return response.data;
}

export async function registerInvoiceRefund(
  id: string,
  data: RegisterInvoiceCashMovementInput,
) {
  const response = await api.post(`/invoice/${id}/refunds`, data);
  return response.data;
}

export async function applyInvoiceCredit(
  id: string,
  data: ApplyInvoiceCreditInput,
) {
  const response = await api.post(`/invoice/${id}/credit-applications`, data);
  return response.data;
}

export async function getInvoiceFinancialSummary(
  id: string,
): Promise<InvoiceFinancialSummary> {
  const response = await api.get<InvoiceFinancialSummary>(
    `/invoice/${id}/financial-summary`,
  );
  return response.data;
}

export async function cancelInvoice(id: string): Promise<Invoice> {
  const response = await api.patch<Invoice>(`/invoice/${id}/cancel`);
  return response.data;
}

export async function getInvoiceDashboardStats(): Promise<InvoiceDashboardStats> {
  const response = await api.get<InvoiceDashboardStats>(
    '/invoice/dashboard/stats',
  );
  return response.data;
}

export async function openInvoicePdf(id: string) {
  const newWindow = window.open('', '_blank');
  if (!newWindow) throw new Error('O navegador bloqueou a abertura do PDF.');

  try {
    const response = await api.get(`/invoice/${id}/pdf`, {
      responseType: 'blob',
    });
    const blobUrl = URL.createObjectURL(
      new Blob([response.data], { type: 'application/pdf' }),
    );
    newWindow.location.href = blobUrl;
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  } catch (error) {
    newWindow.close();
    throw error;
  }
}

export function getInvoiceApiError(error: unknown, fallback: string) {
  return getSafeErrorMessage(error, fallback);
}
