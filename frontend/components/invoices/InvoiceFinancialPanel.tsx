'use client';

import { ArrowLeftRight, Banknote, History, RotateCcw } from 'lucide-react';
import { FormEvent, useState } from 'react';

import { Button, Dialog } from '@/components/ui/enterprise';
import {
  applyInvoiceCredit,
  getInvoiceApiError,
  getInvoices,
  registerInvoiceReceipt,
  registerInvoiceRefund,
  type Invoice,
  type InvoiceFinancialPaymentMethod,
} from '@/services/invoice';

const money = new Intl.NumberFormat('pt-AO', {
  style: 'currency',
  currency: 'AOA',
  minimumFractionDigits: 2,
});

type FinancialAction = 'receipt' | 'refund' | 'credit' | null;

type InvoiceFinancialPanelProps = {
  invoice: Invoice;
  canManage: boolean;
  onChanged: () => Promise<void> | void;
};

const paymentMethods: Array<{
  value: InvoiceFinancialPaymentMethod;
  label: string;
}> = [
  { value: 'BANK_TRANSFER', label: 'Transferência bancária' },
  { value: 'MULTICAIXA_TPA', label: 'Multicaixa / TPA' },
  { value: 'CASH', label: 'Numerário' },
  { value: 'OTHER', label: 'Outro meio confirmado' },
];

function todayInputValue() {
  return new Date().toISOString().slice(0, 10);
}

function newOperationId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(
    /[xy]/g,
    (character) => {
      const random = Math.floor(Math.random() * 16);
      const value = character === 'x' ? random : (random & 0x3) | 0x8;
      return value.toString(16);
    },
  );
}

function actionTitle(action: Exclude<FinancialAction, null>) {
  if (action === 'receipt') return 'Registar recebimento';
  if (action === 'refund') return 'Registar reembolso';
  return 'Compensar crédito';
}

function actionDescription(action: Exclude<FinancialAction, null>) {
  if (action === 'receipt') {
    return 'Confirme um valor efectivamente recebido. Esta operação actualiza o saldo comercial e os recebimentos líquidos.';
  }
  if (action === 'refund') {
    return 'Registe apenas um reembolso efectivamente autorizado e realizado. A nota de crédito, por si só, não cria uma saída de dinheiro.';
  }
  return 'Use o crédito disponível desta factura para liquidar total ou parcialmente outra factura do mesmo cliente. Não será criado qualquer recebimento novo.';
}

export default function InvoiceFinancialPanel({
  invoice,
  canManage,
  onChanged,
}: InvoiceFinancialPanelProps) {
  const summary = invoice.financialSummary;
  const [action, setAction] = useState<FinancialAction>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [movementDate, setMovementDate] = useState(todayInputValue);
  const [paymentMethod, setPaymentMethod] =
    useState<InvoiceFinancialPaymentMethod>('BANK_TRANSFER');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [targetInvoiceId, setTargetInvoiceId] = useState('');
  const [creditTargets, setCreditTargets] = useState<Invoice[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  if (!summary) return null;

  const isCommercialInvoice =
    invoice.documentType === 'NORMAL' &&
    (invoice.fiscalDocumentType === 'FT' ||
      invoice.fiscalDocumentType === null);
  const canRegisterReceipt =
    canManage &&
    isCommercialInvoice &&
    invoice.status !== 'CANCELLED' &&
    summary.accountsReceivable > 0;
  const canRefund =
    canManage &&
    isCommercialInvoice &&
    invoice.status !== 'CANCELLED' &&
    summary.availableCredit > 0 &&
    !summary.legacySettlement;
  const canApplyCredit = canRefund;

  async function openAction(nextAction: Exclude<FinancialAction, null>) {
    setFormError('');
    setAmount('');
    setReason('');
    setReference('');
    setMovementDate(todayInputValue());
    setTargetInvoiceId('');
    setAction(nextAction);

    if (nextAction !== 'credit') return;

    setLoadingTargets(true);
    try {
      const invoices = await getInvoices();
      setCreditTargets(
        invoices.filter(
          (candidate) =>
            candidate.id !== invoice.id &&
            candidate.clientId === invoice.clientId &&
            candidate.documentType === 'NORMAL' &&
            (candidate.fiscalDocumentType === 'FT' ||
              candidate.fiscalDocumentType === null) &&
            candidate.status === 'PENDING',
        ),
      );
    } catch (error) {
      setFormError(
        getInvoiceApiError(
          error,
          'Não foi possível carregar as facturas disponíveis para compensação.',
        ),
      );
    } finally {
      setLoadingTargets(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Indique um valor superior a zero.');
      return;
    }
    if (!reason.trim()) {
      setFormError('Indique o motivo deste movimento.');
      return;
    }
    if (action === 'credit' && !targetInvoiceId) {
      setFormError('Seleccione a factura que receberá a compensação.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const base = {
        operationId: newOperationId(),
        amount: numericAmount,
        movementDate: new Date(`${movementDate}T12:00:00`).toISOString(),
        reason: reason.trim(),
      };

      if (action === 'receipt') {
        await registerInvoiceReceipt(invoice.id, {
          ...base,
          paymentMethod,
          reference: reference.trim() || undefined,
        });
      } else if (action === 'refund') {
        await registerInvoiceRefund(invoice.id, {
          ...base,
          paymentMethod,
          reference: reference.trim() || undefined,
        });
      } else {
        await applyInvoiceCredit(targetInvoiceId, {
          ...base,
          sourceInvoiceId: invoice.id,
        });
      }

      await onChanged();
      setAction(null);
    } catch (error) {
      setFormError(
        getInvoiceApiError(error, 'Não foi possível registar este movimento.'),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mt-5 rounded-xl border border-[var(--fd-border)] bg-[var(--fd-surface)] p-5 shadow-sm">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="font-semibold text-[var(--fd-text-primary)]">
            Situação financeira
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--fd-text-secondary)]">
            Valores comerciais, recebimentos e reembolsos são acompanhados
            separadamente.
          </p>
        </div>
        {isCommercialInvoice ? (
          <div className="flex flex-wrap gap-2">
            {canManage ? (
              <>
                {canRegisterReceipt ? (
                  <button
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-fd-primary px-4 text-xs font-semibold text-white hover:bg-fd-primary-hover"
                    onClick={() => void openAction('receipt')}
                    type="button"
                  >
                    <Banknote className="h-4 w-4" />
                    Registar recebimento
                  </button>
                ) : null}
                {canRefund ? (
                  <button
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-amber-300 px-4 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                    onClick={() => void openAction('refund')}
                    type="button"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Reembolsar
                  </button>
                ) : null}
                {canApplyCredit ? (
                  <button
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-sky-300 px-4 text-xs font-semibold text-sky-800 hover:bg-sky-50"
                    onClick={() => void openAction('credit')}
                    type="button"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                    Compensar crédito
                  </button>
                ) : null}
              </>
            ) : null}
            <button
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--fd-border)] px-4 text-xs font-semibold text-[var(--fd-text-primary)] hover:bg-slate-50"
              onClick={() => setHistoryOpen((current) => !current)}
              type="button"
            >
              <History className="h-4 w-4" />
              Movimentos
            </button>
          </div>
        ) : null}
      </div>

      {summary.legacyFinancialReviewRequired ? (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
          Este documento histórico está marcado como liquidado, mas não possui
          movimentos financeiros para confirmar o tratamento de uma
          rectificação. O histórico foi preservado e requer revisão
          contabilística antes de qualquer reembolso ou compensação.
        </p>
      ) : null}

      <dl className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <FinanceValue label="Total original" value={summary.originalTotal} />
        <FinanceValue
          label="Total rectificado"
          value={summary.rectifiedTotal}
        />
        <FinanceValue
          label="Recebimentos brutos"
          value={summary.grossReceipts}
        />
        <FinanceValue label="Reembolsos" value={summary.refunds} />
        <FinanceValue
          label="Recebimentos líquidos"
          value={summary.netReceipts}
          strong
        />
        <FinanceValue
          label="Saldo a receber"
          value={summary.accountsReceivable}
          strong
        />
        <FinanceValue
          label="Crédito disponível"
          value={summary.availableCredit}
        />
        <FinanceValue
          label="Débitos adicionais"
          value={summary.additionalDebits}
        />
      </dl>

      {historyOpen ? (
        <div className="mt-5 overflow-hidden rounded-lg border border-[var(--fd-border)]">
          <div className="border-b border-[var(--fd-border)] bg-[var(--fd-surface-subtle)] px-4 py-3">
            <h3 className="text-sm font-semibold text-[var(--fd-text-primary)]">
              Histórico financeiro
            </h3>
          </div>
          {summary.history.length ? (
            <ul className="divide-y divide-[var(--fd-border)]">
              {summary.history.map((movement) => (
                <li
                  key={movement.id}
                  className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-[var(--fd-text-primary)]">
                      {movement.type === 'RECEIPT'
                        ? 'Recebimento confirmado'
                        : movement.type === 'REFUND'
                          ? 'Reembolso confirmado'
                          : movement.direction === 'OUTGOING'
                            ? 'Crédito aplicado noutra factura'
                            : 'Crédito recebido por compensação'}
                    </p>
                    <p className="mt-1 text-xs text-[var(--fd-muted)]">
                      {new Date(movement.movementDate).toLocaleDateString(
                        'pt-AO',
                      )}
                      {movement.reference
                        ? ` · Ref. ${movement.reference}`
                        : ''}
                      {movement.relatedInvoice
                        ? ` · ${movement.relatedInvoice.invoiceNumber}`
                        : ''}
                    </p>
                    <p className="mt-1 text-xs text-[var(--fd-text-secondary)]">
                      {movement.reason}
                    </p>
                    {movement.createdBy ? (
                      <p className="mt-1 text-xs text-[var(--fd-muted)]">
                        Registado por {movement.createdBy.name}
                      </p>
                    ) : null}
                  </div>
                  <p className="font-semibold tabular-nums text-[var(--fd-text-primary)]">
                    {movement.type === 'CREDIT_APPLICATION'
                      ? '↔ '
                      : movement.type === 'REFUND'
                        ? '−'
                        : '+'}
                    {money.format(movement.amount)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-5 text-sm text-[var(--fd-text-secondary)]">
              Ainda não existem movimentos financeiros confirmados para esta
              factura.
            </p>
          )}
        </div>
      ) : null}

      <Dialog
        closeOnBackdrop={!submitting}
        closeOnEscape={!submitting}
        description={action ? actionDescription(action) : undefined}
        footer={
          <>
            <Button
              disabled={submitting}
              onClick={() => setAction(null)}
              variant="secondary"
            >
              Cancelar
            </Button>
            <Button
              form="invoice-financial-movement-form"
              loading={submitting}
              type="submit"
            >
              Confirmar movimento
            </Button>
          </>
        }
        onClose={() => {
          if (!submitting) setAction(null);
        }}
        open={action !== null}
        title={action ? actionTitle(action) : undefined}
      >
        {action ? (
          <form
            id="invoice-financial-movement-form"
            onSubmit={submit}
            className="space-y-4"
          >
            {formError ? (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
              >
                {formError}
              </p>
            ) : null}

            {action === 'credit' ? (
              <label className="block text-sm font-medium text-[var(--fd-text-primary)]">
                Factura a liquidar
                <select
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--fd-border)] bg-white px-3 text-sm"
                  disabled={loadingTargets || submitting}
                  onChange={(event) => setTargetInvoiceId(event.target.value)}
                  required
                  value={targetInvoiceId}
                >
                  <option value="">
                    {loadingTargets
                      ? 'A carregar facturas…'
                      : 'Seleccione uma factura'}
                  </option>
                  {creditTargets.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.invoiceNumber} —{' '}
                      {money.format(
                        Number(candidate.totalAmount ?? candidate.total),
                      )}
                    </option>
                  ))}
                </select>
                {!loadingTargets && !creditTargets.length ? (
                  <span className="mt-1 block text-xs font-normal text-[var(--fd-muted)]">
                    Não existe outra factura pendente deste cliente para
                    compensar.
                  </span>
                ) : null}
              </label>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-[var(--fd-text-primary)]">
                Valor
                <input
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--fd-border)] px-3 text-sm"
                  inputMode="decimal"
                  max={
                    action === 'receipt'
                      ? summary.accountsReceivable
                      : summary.availableCredit
                  }
                  min="0.01"
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0,00"
                  required
                  step="0.01"
                  type="number"
                  value={amount}
                />
              </label>
              <label className="block text-sm font-medium text-[var(--fd-text-primary)]">
                Data do movimento
                <input
                  className="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--fd-border)] px-3 text-sm"
                  max={todayInputValue()}
                  onChange={(event) => setMovementDate(event.target.value)}
                  required
                  type="date"
                  value={movementDate}
                />
              </label>
            </div>

            {action !== 'credit' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-[var(--fd-text-primary)]">
                  Meio de pagamento
                  <select
                    className="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--fd-border)] bg-white px-3 text-sm"
                    onChange={(event) =>
                      setPaymentMethod(
                        event.target.value as InvoiceFinancialPaymentMethod,
                      )
                    }
                    value={paymentMethod}
                  >
                    {paymentMethods.map((method) => (
                      <option key={method.value} value={method.value}>
                        {method.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-medium text-[var(--fd-text-primary)]">
                  Referência (opcional)
                  <input
                    className="mt-1.5 min-h-11 w-full rounded-lg border border-[var(--fd-border)] px-3 text-sm"
                    maxLength={120}
                    onChange={(event) => setReference(event.target.value)}
                    value={reference}
                  />
                </label>
              </div>
            ) : null}

            <label className="block text-sm font-medium text-[var(--fd-text-primary)]">
              Motivo
              <textarea
                className="mt-1.5 min-h-24 w-full rounded-lg border border-[var(--fd-border)] px-3 py-2 text-sm"
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
                placeholder={
                  action === 'receipt'
                    ? 'Ex.: Liquidação por transferência confirmada'
                    : action === 'refund'
                      ? 'Ex.: Reembolso autorizado ao cliente'
                      : 'Ex.: Compensação de crédito disponível'
                }
                required
                value={reason}
              />
            </label>
          </form>
        ) : null}
      </Dialog>
    </section>
  );
}

function FinanceValue({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  return (
    <div className="rounded-lg bg-[var(--fd-surface-subtle)] px-3 py-3">
      <dt className="text-xs text-[var(--fd-muted)]">{label}</dt>
      <dd
        className={`mt-1 tabular-nums ${strong ? 'font-semibold text-[var(--fd-text-primary)]' : 'text-[var(--fd-text-secondary)]'}`}
      >
        {money.format(value)}
      </dd>
    </div>
  );
}
