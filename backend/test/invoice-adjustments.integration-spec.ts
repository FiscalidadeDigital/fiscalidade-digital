import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { FiscalRegime, Prisma, TaxType, UserRole } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AuthModule } from '../src/auth/auth.module';
import { AccountingSaftModule } from '../src/accounting-saft/accounting-saft.module';
import { ClientModule } from '../src/client/client.module';
import { DashboardModule } from '../src/dashboard/dashboard.module';
import { InvoiceModule } from '../src/invoice/invoice.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { ProductModule } from '../src/product/product.module';
import { assertIsolatedTestDatabaseEnvironment } from './helpers/test-database';

describe('Invoice adjustment HTTP lifecycle', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let tenantAId: string;
  let tenantBId: string;
  let ownerAToken: string;
  let ownerBToken: string;
  let viewerAToken: string;
  let clientAId: string;
  let productAId: string;
  let clientBId: string;
  let productBId: string;

  const bearer = (token: string) => `Bearer ${token}`;
  const decimal = (value: string | number) => new Prisma.Decimal(value);

  const removeTenantFiscalRecords = async (tenantIds: string[]) => {
    if (!tenantIds.length) return;

    const tenantId = { in: tenantIds };
    await prisma.taxTransaction.deleteMany({ where: { tenantId } });
    await prisma.taxAssessment.deleteMany({ where: { tenantId } });
    await prisma.fiscalObligation.deleteMany({ where: { tenantId } });
  };

  const createSourceInvoice = async (label: string) => {
    const response = await request(app.getHttpServer())
      .post('/invoice')
      .set('Authorization', bearer(ownerAToken))
      .send({
        clientId: clientAId,
        items: [
          {
            productId: productAId,
            productName: label,
            quantity: 1,
            unitPrice: 1,
            electronicOperationType: 'SE',
          },
        ],
      })
      .expect(201);

    return response.body as {
      id: string;
      invoiceNumber: string;
      items: Array<{ id: string }>;
    };
  };

  beforeAll(async () => {
    assertIsolatedTestDatabaseEnvironment();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        AuthModule,
        AccountingSaftModule,
        ClientModule,
        DashboardModule,
        InvoiceModule,
        ProductModule,
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    const runId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const [tenantA, tenantB] = await Promise.all([
      prisma.tenant.create({
        data: {
          name: `Adjustment Tenant A ${runId}`,
          nif: `ADJ-A-${runId}`,
          email: `adjustment-a-${runId}@example.test`,
          status: 'ACTIVE',
          regime: FiscalRegime.GERAL,
          address: 'Rua de teste A',
          city: 'Luanda',
          country: 'AO',
          retentionRate: 0,
        },
      }),
      prisma.tenant.create({
        data: {
          name: `Adjustment Tenant B ${runId}`,
          nif: `ADJ-B-${runId}`,
          email: `adjustment-b-${runId}@example.test`,
          status: 'ACTIVE',
          regime: FiscalRegime.SIMPLIFICADO,
          address: 'Rua de teste B',
          city: 'Benguela',
          country: 'AO',
        },
      }),
    ]);
    tenantAId = tenantA.id;
    tenantBId = tenantB.id;

    await prisma.taxRegimeAssignment.createMany({
      data: [
        {
          tenantId: tenantAId,
          taxType: TaxType.IVA,
          regime: FiscalRegime.GERAL,
          validFrom: new Date('2020-01-01T00:00:00.000Z'),
        },
        {
          tenantId: tenantBId,
          taxType: TaxType.IVA,
          regime: FiscalRegime.SIMPLIFICADO,
          validFrom: new Date('2020-01-01T00:00:00.000Z'),
        },
      ],
    });

    const [ownerA, ownerB, viewerA, clientA, productA, clientB, productB] =
      await Promise.all([
        prisma.user.create({
          data: {
            tenantId: tenantAId,
            email: `adjustment-owner-a-${runId}@example.test`,
            password: 'not-used-by-integration-test',
            name: 'Adjustment Owner A',
            role: UserRole.OWNER,
          },
        }),
        prisma.user.create({
          data: {
            tenantId: tenantBId,
            email: `adjustment-owner-b-${runId}@example.test`,
            password: 'not-used-by-integration-test',
            name: 'Adjustment Owner B',
            role: UserRole.OWNER,
          },
        }),
        prisma.user.create({
          data: {
            tenantId: tenantAId,
            email: `adjustment-viewer-a-${runId}@example.test`,
            password: 'not-used-by-integration-test',
            name: 'Adjustment Viewer A',
            role: UserRole.VIEWER,
          },
        }),
        prisma.client.create({
          data: {
            tenantId: tenantAId,
            name: 'Cliente de teste de ajustes',
            nif: `ADJ-CLIENT-${runId}`,
            address: 'Rua do cliente A',
            city: 'Luanda',
            country: 'AO',
          },
        }),
        prisma.product.create({
          data: {
            tenantId: tenantAId,
            name: 'Serviço catalogado para ajustes',
            price: 100,
            priceAmount: '100.00',
            ivaRate: 14,
            unit: 'SERVICO',
            electronicOperationType: 'SE',
          },
        }),
        prisma.client.create({
          data: {
            tenantId: tenantBId,
            name: 'Cliente do regime simplificado',
            nif: `ADJ-SIMPLIFIED-CLIENT-${runId}`,
            address: 'Rua do cliente B',
            city: 'Benguela',
            country: 'AO',
          },
        }),
        prisma.product.create({
          data: {
            tenantId: tenantBId,
            name: 'Serviço do regime simplificado',
            price: 100,
            priceAmount: '100.00',
            ivaRate: 0,
            unit: 'SERVICO',
            electronicOperationType: 'SE',
          },
        }),
      ]);

    ownerAToken = await jwtService.signAsync({ sub: ownerA.id });
    ownerBToken = await jwtService.signAsync({ sub: ownerB.id });
    viewerAToken = await jwtService.signAsync({ sub: viewerA.id });
    clientAId = clientA.id;
    productAId = productA.id;
    clientBId = clientB.id;
    productBId = productB.id;
  });

  afterAll(async () => {
    if (prisma && tenantAId && tenantBId) {
      await removeTenantFiscalRecords([tenantAId, tenantBId]);
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantAId, tenantBId] } },
      });
    }
    if (app) await app.close();
  });

  it('issues isolated credit/debit notes with preserved values and safe payment rules', async () => {
    const source = await createSourceInvoice('Factura de origem para ajuste');
    const sourceItemId = source.items[0]?.id;
    expect(sourceItemId).toEqual(expect.any(String));

    const adjustmentInput = {
      operationId: '10000000-0000-4000-8000-000000000001',
      sourceInvoiceId: source.id,
      reason: 'Regularização comercial',
      items: [{ sourceInvoiceItemId: sourceItemId, quantity: 0.5 }],
    };

    await request(app.getHttpServer())
      .post('/invoice/credit-note')
      .set('Authorization', bearer(viewerAToken))
      .send(adjustmentInput)
      .expect(403);

    await request(app.getHttpServer())
      .post('/invoice/credit-note')
      .set('Authorization', bearer(ownerBToken))
      .send(adjustmentInput)
      .expect(404);

    const credit = await request(app.getHttpServer())
      .post('/invoice/credit-note')
      .set('Authorization', bearer(ownerAToken))
      .send(adjustmentInput)
      .expect(201);

    expect(credit.body).toEqual(
      expect.objectContaining({
        fiscalDocumentType: 'NC',
        rectifiesInvoiceId: source.id,
        invoiceNumber: expect.stringMatching(/^NC NC\d{4}\/\d{5}$/),
      }),
    );
    expect(decimal(credit.body.subtotalAmount).equals('50.00')).toBe(true);
    expect(decimal(credit.body.ivaAmount).equals('7.00')).toBe(true);
    expect(decimal(credit.body.totalAmount).equals('57.00')).toBe(true);
    expect(credit.body.items).toEqual([
      expect.objectContaining({
        productId: productAId,
        quantity: 0.5,
        sourceInvoiceItemId: sourceItemId,
      }),
    ]);
    expect(decimal(credit.body.items[0]?.taxRate).equals('14')).toBe(true);

    await request(app.getHttpServer())
      .patch(`/invoice/${credit.body.id}/pay`)
      .set('Authorization', bearer(ownerAToken))
      .expect(400);

    const secondCredit = await request(app.getHttpServer())
      .post('/invoice/credit-note')
      .set('Authorization', bearer(ownerAToken))
      .send({
        ...adjustmentInput,
        operationId: '10000000-0000-4000-8000-000000000002',
        reason: 'Regularização complementar',
      })
      .expect(201);

    expect(secondCredit.body).toEqual(
      expect.objectContaining({
        fiscalDocumentType: 'NC',
        rectifiesInvoiceId: source.id,
      }),
    );

    const debitInput = {
      operationId: '10000000-0000-4000-8000-000000000003',
      sourceInvoiceId: source.id,
      reason: 'Complemento comercial',
      items: [
        {
          sourceInvoiceItemId: sourceItemId,
          quantity: 0.5,
          unitPrice: 140,
        },
      ],
    };
    const debit = await request(app.getHttpServer())
      .post('/invoice/debit-note')
      .set('Authorization', bearer(ownerAToken))
      .send(debitInput)
      .expect(201)
      .expect((response) => {
        expect(response.body).toEqual(
          expect.objectContaining({
            fiscalDocumentType: 'ND',
            rectifiesInvoiceId: source.id,
            invoiceNumber: expect.stringMatching(/^ND ND\d{4}\/\d{5}$/),
          }),
        );
      });
    expect(decimal(debit.body.subtotalAmount).equals('70.00')).toBe(true);
    expect(decimal(debit.body.ivaAmount).equals('9.80')).toBe(true);
    expect(decimal(debit.body.totalAmount).equals('79.80')).toBe(true);
    expect(decimal(debit.body.items[0]?.unitPriceAmount).equals('140.00')).toBe(
      true,
    );

    const repeatedDebit = await request(app.getHttpServer())
      .post('/invoice/debit-note')
      .set('Authorization', bearer(ownerAToken))
      .send(debitInput)
      .expect(201);
    expect(repeatedDebit.body.id).toBe(debit.body.id);

    const sourceDetail = await request(app.getHttpServer())
      .get(`/invoice/${source.id}`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(sourceDetail.body.rectificationNotes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: credit.body.id,
          fiscalDocumentType: 'NC',
        }),
        expect.objectContaining({
          id: debit.body.id,
          fiscalDocumentType: 'ND',
        }),
      ]),
    );

    const creditList = await request(app.getHttpServer())
      .get('/invoice?fiscalDocumentType=NC')
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(creditList.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: credit.body.id,
          fiscalDocumentType: 'NC',
        }),
        expect.objectContaining({
          id: secondCredit.body.id,
          fiscalDocumentType: 'NC',
        }),
      ]),
    );

    const debitList = await request(app.getHttpServer())
      .get('/invoice?fiscalDocumentType=ND')
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(
      debitList.body.filter(
        (note: { adjustmentOperationId?: string }) =>
          note.adjustmentOperationId === debitInput.operationId,
      ),
    ).toHaveLength(1);

    await request(app.getHttpServer())
      .post('/invoice/debit-note')
      .set('Authorization', bearer(ownerAToken))
      .send({
        ...adjustmentInput,
        operationId: '10000000-0000-4000-8000-000000000004',
        reason: 'Quantidade acima da origem',
        items: [{ sourceInvoiceItemId: sourceItemId, quantity: 1.1 }],
      })
      .expect(400);
  });

  it('keeps confirmed receipts separate from a credit note on the dashboard', async () => {
    const source = await createSourceInvoice('Origem paga para o painel');
    const sourceItemId = source.items[0]?.id;

    await request(app.getHttpServer())
      .patch(`/invoice/${source.id}/pay`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);

    const dashboardBeforeCredit = await request(app.getHttpServer())
      .get('/dashboard')
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(
      decimal(dashboardBeforeCredit.body.metrics.totalRevenue).equals('114.00'),
    ).toBe(true);

    await request(app.getHttpServer())
      .post('/invoice/credit-note')
      .set('Authorization', bearer(ownerAToken))
      .send({
        operationId: '10000000-0000-4000-8000-000000000005',
        sourceInvoiceId: source.id,
        reason: 'Crédito parcial para o painel',
        items: [{ sourceInvoiceItemId: sourceItemId, quantity: 0.25 }],
      })
      .expect(201);

    const dashboardAfterCredit = await request(app.getHttpServer())
      .get('/dashboard')
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(
      decimal(dashboardAfterCredit.body.metrics.totalRevenue).equals('114.00'),
    ).toBe(true);
    expect(
      decimal(dashboardAfterCredit.body.metrics.clientCredits).equals('28.50'),
    ).toBe(true);

    const sourceFinancial = await request(app.getHttpServer())
      .get(`/invoice/${source.id}/financial-summary`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(decimal(sourceFinancial.body.rectifiedTotal).equals('85.50')).toBe(
      true,
    );
    expect(decimal(sourceFinancial.body.grossReceipts).equals('114.00')).toBe(
      true,
    );
  });

  it('records receipts, refunds and credit compensation without inventing cash movements', async () => {
    const movementDate = () => new Date(Date.now() - 60_000).toISOString();
    const receipt = (invoiceId: string, operationId: string, amount: number) =>
      request(app.getHttpServer())
        .post(`/invoice/${invoiceId}/receipts`)
        .set('Authorization', bearer(ownerAToken))
        .send({
          operationId,
          amount,
          movementDate: movementDate(),
          paymentMethod: 'BANK_TRANSFER',
          reference: `RC-${operationId.slice(-4)}`,
          reason: 'Recebimento confirmado para validação.',
        });
    const creditNote = (
      source: { id: string; items: Array<{ id: string }> },
      operationId: string,
      quantity = 0.5,
    ) =>
      request(app.getHttpServer())
        .post('/invoice/credit-note')
        .set('Authorization', bearer(ownerAToken))
        .send({
          operationId,
          sourceInvoiceId: source.id,
          reason: 'Rectificação comercial confirmada.',
          items: [
            {
              sourceInvoiceItemId: source.items[0]?.id,
              quantity,
            },
          ],
        });

    // Factura pendente + nota de crédito: apenas o saldo comercial diminui.
    const unpaidSource = await createSourceInvoice(
      'Origem pendente com crédito',
    );
    await creditNote(
      unpaidSource,
      '40000000-0000-4000-8000-000000000001',
    ).expect(201);
    const unpaidSummary = await request(app.getHttpServer())
      .get(`/invoice/${unpaidSource.id}/financial-summary`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(decimal(unpaidSummary.body.rectifiedTotal).equals('57.00')).toBe(
      true,
    );
    expect(decimal(unpaidSummary.body.grossReceipts).isZero()).toBe(true);
    expect(decimal(unpaidSummary.body.accountsReceivable).equals('57.00')).toBe(
      true,
    );

    // Factura paga + crédito: o dinheiro confirmado mantém-se até existir
    // um reembolso explícito; o excesso passa a crédito do cliente.
    const paidSource = await createSourceInvoice('Origem paga com crédito');
    await receipt(
      paidSource.id,
      '40000000-0000-4000-8000-000000000002',
      114,
    ).expect(201);
    await creditNote(paidSource, '40000000-0000-4000-8000-000000000003').expect(
      201,
    );
    const paidSummary = await request(app.getHttpServer())
      .get(`/invoice/${paidSource.id}/financial-summary`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(decimal(paidSummary.body.grossReceipts).equals('114.00')).toBe(true);
    expect(decimal(paidSummary.body.netReceipts).equals('114.00')).toBe(true);
    expect(decimal(paidSummary.body.availableCredit).equals('57.00')).toBe(
      true,
    );
    expect(decimal(paidSummary.body.accountsReceivable).isZero()).toBe(true);

    const firstRefund = {
      operationId: '40000000-0000-4000-8000-000000000004',
      amount: 20,
      movementDate: movementDate(),
      paymentMethod: 'BANK_TRANSFER',
      reference: 'RB-0004',
      reason: 'Reembolso parcial autorizado.',
    };
    const refund = await request(app.getHttpServer())
      .post(`/invoice/${paidSource.id}/refunds`)
      .set('Authorization', bearer(ownerAToken))
      .send(firstRefund)
      .expect(201);
    const repeatedRefund = await request(app.getHttpServer())
      .post(`/invoice/${paidSource.id}/refunds`)
      .set('Authorization', bearer(ownerAToken))
      .send(firstRefund)
      .expect(201);
    expect(repeatedRefund.body.id).toBe(refund.body.id);

    let paidAfterPartialRefund = await request(app.getHttpServer())
      .get(`/invoice/${paidSource.id}/financial-summary`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(decimal(paidAfterPartialRefund.body.refunds).equals('20.00')).toBe(
      true,
    );
    expect(
      decimal(paidAfterPartialRefund.body.netReceipts).equals('94.00'),
    ).toBe(true);
    expect(
      decimal(paidAfterPartialRefund.body.availableCredit).equals('37.00'),
    ).toBe(true);

    await request(app.getHttpServer())
      .post(`/invoice/${paidSource.id}/refunds`)
      .set('Authorization', bearer(ownerAToken))
      .send({
        ...firstRefund,
        operationId: '40000000-0000-4000-8000-000000000005',
        amount: 37,
        reference: 'RB-0005',
        reason: 'Reembolso final autorizado.',
      })
      .expect(201);
    paidAfterPartialRefund = await request(app.getHttpServer())
      .get(`/invoice/${paidSource.id}/financial-summary`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(
      decimal(paidAfterPartialRefund.body.netReceipts).equals('57.00'),
    ).toBe(true);
    expect(decimal(paidAfterPartialRefund.body.availableCredit).isZero()).toBe(
      true,
    );
    await request(app.getHttpServer())
      .post(`/invoice/${paidSource.id}/refunds`)
      .set('Authorization', bearer(ownerAToken))
      .send({
        ...firstRefund,
        operationId: '40000000-0000-4000-8000-000000000006',
        amount: 0.01,
        reference: 'RB-0006',
      })
      .expect(400);

    // Pagamento parcial + crédito mantém o saldo correcto, sem duplicar caixa.
    const partiallyPaidSource = await createSourceInvoice(
      'Origem parcialmente paga',
    );
    await receipt(
      partiallyPaidSource.id,
      '40000000-0000-4000-8000-000000000007',
      50,
    ).expect(201);
    await creditNote(
      partiallyPaidSource,
      '40000000-0000-4000-8000-000000000008',
    ).expect(201);
    const partialSummary = await request(app.getHttpServer())
      .get(`/invoice/${partiallyPaidSource.id}/financial-summary`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(decimal(partialSummary.body.accountsReceivable).equals('7.00')).toBe(
      true,
    );
    expect(decimal(partialSummary.body.availableCredit).isZero()).toBe(true);

    // Nota de débito aumenta apenas o valor comercial devido e é liquidada
    // por recebimento confirmado.
    const debitSource = await createSourceInvoice(
      'Origem para débito adicional',
    );
    await request(app.getHttpServer())
      .post('/invoice/debit-note')
      .set('Authorization', bearer(ownerAToken))
      .send({
        operationId: '40000000-0000-4000-8000-000000000009',
        sourceInvoiceId: debitSource.id,
        reason: 'Complemento de preço validado.',
        items: [
          { sourceInvoiceItemId: debitSource.items[0]?.id, quantity: 0.5 },
        ],
      })
      .expect(201);
    const debitSummary = await request(app.getHttpServer())
      .get(`/invoice/${debitSource.id}/financial-summary`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(decimal(debitSummary.body.additionalDebits).equals('57.00')).toBe(
      true,
    );
    expect(decimal(debitSummary.body.accountsReceivable).equals('171.00')).toBe(
      true,
    );
    await receipt(
      debitSource.id,
      '40000000-0000-4000-8000-000000000010',
      171,
    ).expect(201);

    // Compensação consome crédito do cliente e abate outra factura, sem somar
    // um novo recebimento.
    const creditSource = await createSourceInvoice('Origem para compensação');
    await receipt(
      creditSource.id,
      '40000000-0000-4000-8000-000000000011',
      114,
    ).expect(201);
    await creditNote(
      creditSource,
      '40000000-0000-4000-8000-000000000012',
    ).expect(201);
    const compensationTarget = await createSourceInvoice(
      'Destino de compensação',
    );
    const compensationInput = {
      operationId: '40000000-0000-4000-8000-000000000013',
      sourceInvoiceId: creditSource.id,
      amount: 57,
      movementDate: movementDate(),
      reason: 'Compensação de crédito do cliente.',
    };
    const creditApplication = await request(app.getHttpServer())
      .post(`/invoice/${compensationTarget.id}/credit-applications`)
      .set('Authorization', bearer(ownerAToken))
      .send(compensationInput)
      .expect(201);
    const repeatedApplication = await request(app.getHttpServer())
      .post(`/invoice/${compensationTarget.id}/credit-applications`)
      .set('Authorization', bearer(ownerAToken))
      .send(compensationInput)
      .expect(201);
    expect(repeatedApplication.body.id).toBe(creditApplication.body.id);
    const [creditSourceSummary, targetSummary] = await Promise.all([
      request(app.getHttpServer())
        .get(`/invoice/${creditSource.id}/financial-summary`)
        .set('Authorization', bearer(ownerAToken))
        .expect(200),
      request(app.getHttpServer())
        .get(`/invoice/${compensationTarget.id}/financial-summary`)
        .set('Authorization', bearer(ownerAToken))
        .expect(200),
    ]);
    expect(decimal(creditSourceSummary.body.availableCredit).isZero()).toBe(
      true,
    );
    expect(decimal(targetSummary.body.grossReceipts).isZero()).toBe(true);
    expect(decimal(targetSummary.body.creditApplied).equals('57.00')).toBe(
      true,
    );
    expect(decimal(targetSummary.body.accountsReceivable).equals('57.00')).toBe(
      true,
    );

    // A mesma operação concorrente não pode gerar dois reembolsos nem deixar
    // o crédito negativo.
    const concurrentSource = await createSourceInvoice(
      'Origem concorrente de reembolso',
    );
    await receipt(
      concurrentSource.id,
      '40000000-0000-4000-8000-000000000014',
      114,
    ).expect(201);
    await creditNote(
      concurrentSource,
      '40000000-0000-4000-8000-000000000015',
    ).expect(201);
    const concurrentResponses = await Promise.all([
      request(app.getHttpServer())
        .post(`/invoice/${concurrentSource.id}/refunds`)
        .set('Authorization', bearer(ownerAToken))
        .send({
          operationId: '40000000-0000-4000-8000-000000000016',
          amount: 40,
          movementDate: movementDate(),
          paymentMethod: 'BANK_TRANSFER',
          reason: 'Reembolso concorrente A.',
        }),
      request(app.getHttpServer())
        .post(`/invoice/${concurrentSource.id}/refunds`)
        .set('Authorization', bearer(ownerAToken))
        .send({
          operationId: '40000000-0000-4000-8000-000000000017',
          amount: 40,
          movementDate: movementDate(),
          paymentMethod: 'BANK_TRANSFER',
          reason: 'Reembolso concorrente B.',
        }),
    ]);
    expect(
      concurrentResponses.map((response) => response.status).sort(),
    ).toEqual([201, 400]);
    const concurrentSummary = await request(app.getHttpServer())
      .get(`/invoice/${concurrentSource.id}/financial-summary`)
      .set('Authorization', bearer(ownerAToken))
      .expect(200);
    expect(
      decimal(concurrentSummary.body.refunds).lessThanOrEqualTo('57.00'),
    ).toBe(true);
    expect(
      decimal(concurrentSummary.body.availableCredit).greaterThanOrEqualTo(0),
    ).toBe(true);

    // Um identificador de operacao usado em facturas diferentes tambem fica
    // serializado: uma unica entrada e confirmada e a outra e rejeitada de
    // forma controlada, sem depender do erro bruto da base de dados.
    const [sameOperationFirst, sameOperationSecond] = await Promise.all([
      createSourceInvoice('Primeira factura de operacao unica'),
      createSourceInvoice('Segunda factura de operacao unica'),
    ]);
    const sameOperationId = '40000000-0000-4000-8000-000000000019';
    const sameOperationResponses = await Promise.all([
      receipt(sameOperationFirst.id, sameOperationId, 10),
      receipt(sameOperationSecond.id, sameOperationId, 10),
    ]);
    expect(
      sameOperationResponses.map((response) => response.status).sort(),
    ).toEqual([201, 409]);

    // Nenhum tenant pode consultar ou movimentar facturas de outro tenant.
    await request(app.getHttpServer())
      .post(`/invoice/${unpaidSource.id}/receipts`)
      .set('Authorization', bearer(ownerBToken))
      .send({
        operationId: '40000000-0000-4000-8000-000000000018',
        amount: 1,
        movementDate: movementDate(),
        paymentMethod: 'CASH',
        reason: 'Tentativa isolada.',
      })
      .expect(404);

    const [invoiceStats, dashboard] = await Promise.all([
      request(app.getHttpServer())
        .get('/invoice/dashboard/stats')
        .set('Authorization', bearer(ownerAToken))
        .expect(200),
      request(app.getHttpServer())
        .get('/dashboard')
        .set('Authorization', bearer(ownerAToken))
        .expect(200),
    ]);
    expect(
      decimal(invoiceStats.body.netReceipts).equals(
        dashboard.body.metrics.netReceipts,
      ),
    ).toBe(true);
    expect(
      decimal(invoiceStats.body.accountsReceivable).equals(
        dashboard.body.metrics.accountsReceivable,
      ),
    ).toBe(true);
  });

  it('emits simplified-regime invoices and notes with exportable fiscal metadata', async () => {
    const source = await request(app.getHttpServer())
      .post('/invoice')
      .set('Authorization', bearer(ownerBToken))
      .send({
        clientId: clientBId,
        items: [
          {
            productId: productBId,
            productName: 'Serviço simplificado',
            quantity: 1,
            unitPrice: 100,
            electronicOperationType: 'SE',
          },
        ],
      })
      .expect(201);

    expect(source.body).toEqual(
      expect.objectContaining({
        fiscalDocumentType: 'FT',
        invoiceNumber: expect.stringMatching(/^FT FT\d{4}\/\d{5}$/),
        notes: expect.stringContaining('IVA - Regime Simplificado'),
      }),
    );
    expect(source.body.items[0]).toEqual(
      expect.objectContaining({
        taxType: 'IVA',
        taxCode: 'OUT',
        taxExemptionCode: 'M00',
        taxExemptionReason: 'IVA - Regime Simplificado',
      }),
    );
    expect(decimal(source.body.items[0].taxRate).isZero()).toBe(true);

    const credit = await request(app.getHttpServer())
      .post('/invoice/credit-note')
      .set('Authorization', bearer(ownerBToken))
      .send({
        operationId: '20000000-0000-4000-8000-000000000001',
        sourceInvoiceId: source.body.id,
        reason: 'Ajuste simplificado',
        items: [
          {
            sourceInvoiceItemId: source.body.items[0].id,
            quantity: 0.5,
          },
        ],
      })
      .expect(201);

    expect(credit.body).toEqual(
      expect.objectContaining({
        fiscalDocumentType: 'NC',
        invoiceNumber: expect.stringMatching(/^NC NC\d{4}\/\d{5}$/),
      }),
    );
    expect(credit.body.items[0]).toEqual(
      expect.objectContaining({
        taxCode: 'OUT',
        taxExemptionCode: 'M00',
        taxExemptionReason: 'IVA - Regime Simplificado',
      }),
    );

    const fiscalYear = new Date().getFullYear();
    const preflight = await request(app.getHttpServer())
      .get(`/accounting/saft/preflight?fiscalYear=${fiscalYear}`)
      .set('Authorization', bearer(ownerBToken))
      .expect(200);
    const preflightMessages = preflight.body.issues
      .map((issue: { message: string }) => issue.message)
      .join('\n');
    expect(preflightMessages).not.toContain('numeração');
    expect(preflightMessages).not.toContain('classificação fiscal');
    expect(preflightMessages).not.toContain('taxa zero');
  });

  it('serialises numbering for simultaneous notes from different source invoices', async () => {
    const [firstSource, secondSource] = await Promise.all([
      createSourceInvoice('Origem concorrente A'),
      createSourceInvoice('Origem concorrente B'),
    ]);

    const [firstNote, secondNote] = await Promise.all([
      request(app.getHttpServer())
        .post('/invoice/debit-note')
        .set('Authorization', bearer(ownerAToken))
        .send({
          operationId: '30000000-0000-4000-8000-000000000001',
          sourceInvoiceId: firstSource.id,
          reason: 'Complemento A',
          items: [
            { sourceInvoiceItemId: firstSource.items[0]?.id, quantity: 0.25 },
          ],
        })
        .expect(201),
      request(app.getHttpServer())
        .post('/invoice/debit-note')
        .set('Authorization', bearer(ownerAToken))
        .send({
          operationId: '30000000-0000-4000-8000-000000000002',
          sourceInvoiceId: secondSource.id,
          reason: 'Complemento B',
          items: [
            { sourceInvoiceItemId: secondSource.items[0]?.id, quantity: 0.25 },
          ],
        })
        .expect(201),
    ]);

    expect(
      new Set([firstNote.body.invoiceNumber, secondNote.body.invoiceNumber])
        .size,
    ).toBe(2);
    expect(
      new Set([firstNote.body.fiscalSequence, secondNote.body.fiscalSequence])
        .size,
    ).toBe(2);
  });
});
