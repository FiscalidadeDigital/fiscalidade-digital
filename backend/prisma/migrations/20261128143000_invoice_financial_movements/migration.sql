-- Movimentos financeiros separados dos documentos fiscais.
--
-- A migração é apenas aditiva: não recalcula facturas históricas, não cria
-- recebimentos nem reembolsos implícitos e não altera saldos existentes.

DO $$
BEGIN
  CREATE TYPE "InvoiceFinancialMovementType" AS ENUM (
    'RECEIPT',
    'REFUND',
    'CREDIT_APPLICATION'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE TYPE "InvoiceFinancialMovementStatus" AS ENUM (
    'CONFIRMED',
    'CANCELLED'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  CREATE TYPE "InvoiceFinancialPaymentMethod" AS ENUM (
    'BANK_TRANSFER',
    'MULTICAIXA_TPA',
    'CASH',
    'OTHER'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS "InvoiceFinancialMovement" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "creditSourceInvoiceId" TEXT,
  "type" "InvoiceFinancialMovementType" NOT NULL,
  "status" "InvoiceFinancialMovementStatus" NOT NULL DEFAULT 'CONFIRMED',
  "amount" DECIMAL(20, 2) NOT NULL,
  "paymentMethod" "InvoiceFinancialPaymentMethod",
  "movementDate" TIMESTAMP(3) NOT NULL,
  "reference" TEXT,
  "reason" TEXT NOT NULL,
  "operationId" TEXT NOT NULL,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "InvoiceFinancialMovement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "InvoiceFinancialMovement_tenantId_operationId_key"
  ON "InvoiceFinancialMovement"("tenantId", "operationId");

CREATE INDEX IF NOT EXISTS "InvoiceFinancialMovement_tenantId_invoiceId_status_movementDate_idx"
  ON "InvoiceFinancialMovement"("tenantId", "invoiceId", "status", "movementDate");

CREATE INDEX IF NOT EXISTS "InvoiceFinancialMovement_tenantId_creditSourceInvoiceId_status_idx"
  ON "InvoiceFinancialMovement"("tenantId", "creditSourceInvoiceId", "status");

CREATE INDEX IF NOT EXISTS "InvoiceFinancialMovement_tenantId_clientId_status_movementDate_idx"
  ON "InvoiceFinancialMovement"("tenantId", "clientId", "status", "movementDate");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'InvoiceFinancialMovement_tenantId_fkey'
  ) THEN
    ALTER TABLE "InvoiceFinancialMovement"
      ADD CONSTRAINT "InvoiceFinancialMovement_tenantId_fkey"
      FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'InvoiceFinancialMovement_clientId_fkey'
  ) THEN
    ALTER TABLE "InvoiceFinancialMovement"
      ADD CONSTRAINT "InvoiceFinancialMovement_clientId_fkey"
      FOREIGN KEY ("clientId") REFERENCES "Client"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'InvoiceFinancialMovement_invoiceId_fkey'
  ) THEN
    ALTER TABLE "InvoiceFinancialMovement"
      ADD CONSTRAINT "InvoiceFinancialMovement_invoiceId_fkey"
      FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'InvoiceFinancialMovement_creditSourceInvoiceId_fkey'
  ) THEN
    ALTER TABLE "InvoiceFinancialMovement"
      ADD CONSTRAINT "InvoiceFinancialMovement_creditSourceInvoiceId_fkey"
      FOREIGN KEY ("creditSourceInvoiceId") REFERENCES "Invoice"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'InvoiceFinancialMovement_createdById_fkey'
  ) THEN
    ALTER TABLE "InvoiceFinancialMovement"
      ADD CONSTRAINT "InvoiceFinancialMovement_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

-- Reversão documentada: confirmar primeiro que não existem movimentos novos;
-- remover então as chaves, índices e tabela. Não há reversão automática para
-- preservar a rastreabilidade de movimentos já confirmados.
