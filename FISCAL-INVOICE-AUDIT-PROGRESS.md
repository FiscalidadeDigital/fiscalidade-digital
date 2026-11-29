# Fiscalidade Digital — Auditoria de Facturação

## Estado inicial

- Início da missão: 20-11-2026 (Africa/Luanda).
- Worktree de trabalho: `C:\Users\rokhan\fiscalidade-digital\.tmp\fiscal-publication-20261119`.
- Branch: `codex/fiscal-publication-20261119`.
- Referência inicial: `3cf02e2` (igual à referência local de `origin/main`).
- O worktree principal `codex/fiscal-flow-safety` contém alterações não publicadas de outro trabalho e não será alterado por esta missão.
- Não foi executada qualquer migração, escrita remota ou alteração de documentos existentes.

## Diagnóstico concluído

O levantamento foi feito antes de qualquer alteração. Foram confirmados os seguintes defeitos:

1. Uma nota de crédito parcial bloqueia todas as notas de crédito seguintes, em vez de controlar o saldo por linha.
2. Uma nota de débito não permite indicar a correcção de preço/valor e podia ser repetida sem controlo acumulado.
3. A ligação entre uma nota e a linha de origem não era persistida, impedindo histórico completo, limites acumulados e protecção fiável contra pedidos repetidos.
4. A confirmação automática das notas não deixava registo de auditoria; a factura de origem também não apresentava o respectivo histórico de notas.
5. Alguns totais de relatórios e histórico podiam excluir notas ou incluir documentos anulados.
6. O PDF podia ultrapassar a área reservada quando as observações ou descrições eram extensas.
7. O isolamento por empresa e as permissões das rotas de facturação foram revistos e mantêm-se aplicados.

As regras fiscais que não podem ser confirmadas com os dados existentes não serão presumidas. As correcções limitam-se a preservar a factura de origem, manter os impostos já calculados na origem e impedir valores/quantidades além do saldo documentado.

## Correcções já presentes na referência inicial

- Validação automática antes da emissão de notas e bloqueio de facturas antigas sem linhas registadas.
- Recuperação defensiva da lista quando a contagem de documentos diverge da apresentação.

## Correcções implementadas

- Adicionada uma migração somente aditiva para guardar a operação da nota, a validação automática e a linha de origem. Não há alteração, recálculo ou remoção de documentos históricos.
- Notas de crédito agora permitem várias rectificações parciais até ao saldo por linha; quantidade e valor acumulados acima do documento de origem são bloqueados dentro da mesma transacção.
- Notas de débito agora recebem o valor adicional por unidade, ficam ligadas à factura e linha de origem e são protegidas contra repetição por duplo clique ou falha de comunicação.
- A emissão da nota grava a validação automática e a auditoria na mesma operação. O pagamento e o cancelamento também mantêm o respectivo registo de auditoria na mesma operação.
- Facturas de origem mostram as notas relacionadas; documentos históricos sem linhas continuam protegidos e pedem recuperação do documento de origem, sem edição da factura emitida.
- Relatórios, histórico, painel e motor fiscal passam a tratar crédito como redução, débito como acréscimo e documentos anulados fora dos totais monetários.
- A data de vencimento pode ser indicada na emissão, é preservada na conversão de Pro Forma e aparece no PDF.
- O PDF foi reforçado para descrições e observações extensas, sem sobrepor totais ou rodapé.
- A exportação SAF-T permanece bloqueada enquanto não existir confirmação oficial de certificação; uma configuração local não é apresentada como prova de disponibilidade externa.

## Testes da missão

- Validação do schema Prisma: aprovada em 21-11-2026, com URL local fictícia e sem ligação à base de dados.
- TypeScript direccionado do backend (facturas, pagamentos, motor fiscal e painel): aprovado.
- Facturas, notas e PDF: 33 verificações aprovadas; a verificação posterior da emissão e auditoria automática totalizou 19 verificações aprovadas.
- Pagamentos: 5 verificações aprovadas, incluindo repetição segura, concorrência e limite de saldo.
- Histórico e motor fiscal: 7 verificações aprovadas.
- SAF-T: 6 verificações aprovadas.
- TypeScript do frontend: aprovado.
- Interface de facturas e relatórios: 10 verificações aprovadas.
- A integração HTTP com base de dados não foi executada: não existe `DATABASE_URL` de teste no worktree e o serviço local de base de dados não está disponível. Nenhuma base remota foi usada.
- Build do frontend: aprovado.
- Compilação do backend: aprovada. O comando completo ficou bloqueado na obtenção de um componente Prisma indisponível no ambiente local, antes da compilação; por isso não é marcado como aprovado na íntegra.

## Actualização de validação final

- Build do frontend: aprovado em 21-11-2026.
- Compilação do backend: aprovada em 21-11-2026.
- O comando completo do backend ficou dependente de descarregar um componente local do Prisma, indisponível neste ambiente; a compilação do serviço foi executada directamente e terminou sem erros.
- A verificação completa de lint excedeu o limite local de 60 segundos antes de devolver um resultado; não é marcada como aprovada.
- A integração HTTP com base de dados continua pendente apenas por não existir uma base de dados de teste local disponível. Nenhuma base de dados remota foi usada.

## Estado do Git e deploy

- Commit local preparado: `1dc01e8` (`fix(fiscal): strengthen invoice adjustments`).
- A branch `codex/fiscal-publication-20261119` foi enviada para solicitar a pré-publicação autorizada.
- A confirmação do estado no painel de publicação não ficou disponível nesta sessão; a pré-publicação não é declarada concluída sem essa confirmação.
- A migração não foi aplicada a qualquer base de dados.
- Produção exige nova autorização explícita para este conjunto de alterações e confirmação do plano de reversão.

## Retoma da pré-publicação — 22-11-2026

### Base de dados isolada e migrações

- Foi criada uma instância PostgreSQL temporária e isolada, limitada a `127.0.0.1:55432`, com a base `fiscalidade_invoice_integration_test_20261121` e dados exclusivamente de teste. Não foram usados dados, credenciais ou serviços de produção.
- As 42 migrações foram aplicadas do zero nessa base. A verificação posterior confirmou que o schema está actualizado.
- A migração `20261121093000_invoice_adjustment_integrity` foi inspeccionada nessa base: as duas relações novas usam `ON DELETE RESTRICT`, `ON UPDATE CASCADE` e `NOT VALID`, tal como confirmado no catálogo PostgreSQL.
- A migração é somente aditiva: acrescenta colunas, índices e relações; não altera nem apaga facturas existentes. As relações `NOT VALID` protegem as novas emissões sem bloquear uma instalação por referências históricas. A validação futura das referências históricas continua recomendada antes de remover essa salvaguarda.

### Integração fiscal executada

- A suite HTTP isolada de facturas, notas de crédito e notas de débito terminou com **4 de 4 verificações aprovadas** (76,945 s).
- Foram validados emissão, IVA, subtotal e total; criação de notas de crédito e débito; ligação à factura e linha de origem; prevenção de repetição por identificador de operação; limites acumulados; isolamento por empresa; e numeração concorrente.
- A factura de origem passou a ser confirmada pelo teste como apresentando as duas notas relacionadas.
- O painel foi validado no mesmo cenário: uma factura paga de 114,00 Kz passou a 85,50 Kz após uma nota de crédito activa de 28,50 Kz.
- O atalho local `test:integration:local` ainda tem uma referência antiga para o executável de testes dentro do worktree. A suite foi por isso executada directamente, com as mesmas protecções de isolamento, e passou. O atalho deve ser corrigido numa tarefa própria antes de o adoptar em automatizações.

### Lint, estilo e builds

- Lint completo do frontend: **0 erros e 15 avisos**, exactamente o mesmo resultado da referência `origin/main`; não foram introduzidos avisos novos pela versão fiscal.
- Medição preliminar do lint do backend: **6 014 erros e 289 avisos**. Este resultado foi substituído pela comparação completa e reprodutível registada na correcção final abaixo.
- A formatação do DTO alterado foi ajustada e a verificação de espaços em branco do conjunto de alterações terminou sem falhas.
- Build optimizado do frontend: aprovado.
- Compilação directa do backend: aprovada. O bloqueio então observado no comando completo foi posteriormente resolvido e o resultado final encontra-se registado abaixo.

### Resultado e bloqueios

- Nenhuma alteração foi publicada em produção e nenhuma base de dados remota foi alterada nesta retoma.
- As validações funcionais, a migração isolada, os cálculos, os documentos relacionados, a prevenção de duplicados e o painel estão aprovados.
- Este estado preliminar foi substituído pela validação final abaixo, que confirma os builds completos, a integração isolada e a situação actual do lint.
- Antes de solicitar produção, é necessário aceitar formalmente a dívida histórica do lint global ou resolvê-la, além de ensaiar a migração com cópia de segurança e plano de reversão da base de produção.

## Correcção final e preparação para revisão — 22-11-2026

### Bloqueios resolvidos

- O comando local de integração passou a localizar o executável de testes dentro do backend e a reutilizar o motor Prisma já instalado. Assim, os testes locais não dependem de descarregar componentes nem de qualquer credencial externa.
- O bloqueio do build completo do backend foi confirmado como uma configuração inválida de proxy do ambiente, e não como uma dependência ou falha do serviço. Com o motor local disponível e sem esse proxy, `npm run build` terminou com sucesso.
- Os testes afectados pela emissão de documentos foram tipados e formatados sem alterar regras fiscais, cálculos, fluxos de pagamento ou comportamento da aplicação.

### Validações executadas nesta retoma

- TypeScript do backend: aprovado (`tsc --noEmit`).
- TypeScript do frontend: aprovado (`tsc --noEmit`).
- Build completo do backend: aprovado em 22-11-2026 (`prisma generate` e `nest build`).
- Build optimizado do frontend: aprovado nesta mesma versão antes das correcções exclusivamente de teste; não houve alteração de código do frontend depois dessa confirmação. A repetição também compilou e validou os tipos antes da fase final de optimização.
- Prisma: schema válido e 42 migrações confirmadas como aplicadas e actualizadas numa instância PostgreSQL temporária em `127.0.0.1:55434`.
- Integração HTTP fiscal: **4 de 4 verificações aprovadas** (31,738 s) na base isolada. Foram confirmados emissão de factura, IVA, subtotal e total, notas de crédito e débito, documentos relacionados, limites acumulados, prevenção de duplicados, regras de pagamento, isolamento por empresa, numeração concorrente e actualização do painel.
- A instância de teste e os seus dados foram encerrados e removidos após a validação. Não foi usada qualquer base ou dado de produção.

### Lint e risco de migração

- O lint completo do backend terminou com **4 771 erros e 257 avisos**, pelo que mantém saída técnica não nula. Uma comparação com a referência principal usando o mesmo comando registou **6 473 erros e 277 avisos**; esta versão fica **1 702 erros e 20 avisos abaixo** dessa referência. Não foram desactivadas regras nem ocultados erros.
- As correcções desta preparação eliminaram as ocorrências de estilo e tipagem introduzidas nos testes e serviços fiscais alterados. A dívida remanescente é anterior e global ao âmbito desta publicação, devendo ser tratada numa iniciativa própria.
- A única migração nova é aditiva: acrescenta campos, índices e relações `NOT VALID`; não contém `DROP`, `TRUNCATE`, remoção de dados ou recálculo de facturas existentes. O risco remanescente para produção é operacional: validar referências históricas antes de tornar obrigatórias as novas relações.

### Estado para publicação

- A versão está tecnicamente validada para **revisão da branch**, com builds, schema, migrações isoladas e integração fiscal aprovados.
- Não foi feito deploy nem alterada produção.
- A aprovação de produção continua dependente de aceitar formalmente a dívida histórica do lint global ou de a resolver; esse ponto não foi ocultado nem convertido numa aprovação indevida.

## Preparacao de encerramento - 28-11-2026

### Correccoes actuais

- A pre-publicacao passou a falhar de forma segura: sem uma ligacao propria e valida, os pedidos deixam de poder seguir para o servico oficial e recebem uma indisponibilidade controlada. Quando existe ligacao configurada para a pre-publicacao, e usada exclusivamente essa ligacao.
- Foi corrigida a apresentacao dos PDFs de nota de credito e nota de debito: o estado de pagamento deixou de sobrepor a referencia do documento rectificado, o conteudo foi reposicionado e o cabecalho foi ajustado para nao cortar a designacao do documento.

### Evidencia de validacao

- A proteccao da pre-publicacao foi verificada em dois cenarios: sem ligacao propria e com ligacao exclusiva configurada; ambos aprovados.
- A validacao de tipos e a verificacao dirigida do frontend foram aprovadas. O build optimizado completo do frontend terminou com sucesso em 28-11-2026.
- Os testes do gerador de PDFs foram aprovados: **13 de 13**. Foram gerados e inspeccionados localmente PDFs ficticios de factura, nota de credito e nota de debito; os tres ficaram numa pagina A4, com valores, referencia do documento e totais legiveis.
- A validacao de tipos, o lint dirigido e a compilacao completa do backend foram aprovados. Mantem-se validos os testes de integracao isolados ja registados para factura, nota de credito, nota de debito, IVA, documentos relacionados, limites acumulados, prevencao de duplicados, isolamento por empresa e actualizacao do painel.
- As migracoes foram revistas como aditivas, sem `DROP`, `TRUNCATE` ou remocao de dados. A verificacao real de compatibilidade ja foi feita apenas na base PostgreSQL isolada descrita acima; essa instancia foi removida depois dos testes.

### Bloqueios reais antes de producao

- A pre-publicacao isolada ainda nao pode ser considerada configurada: nesta sessao nao foi possivel confirmar nem alterar as definicoes administrativas necessarias para ligar um backend e uma base de dados exclusivos de teste. A proteccao no codigo impede que uma pre-publicacao sem configuracao valida use automaticamente o servico oficial.
- As duas pre-publicacoes criadas para o commit `0816cae` foram marcadas como concluidas com sucesso pela plataforma em 28-11-2026, mas os respectivos enderecos apresentam a pagina de inicio de sessao da plataforma quando consultados sem credenciais. Por isso a aplicacao publicada e a sua API nao puderam ser validadas nesta sessao; o acesso protegido precisa de ser disponibilizado a quem fara a validacao funcional.
- Nao foi possivel confirmar a copia de seguranca de producao, o procedimento de reversao executavel, as variaveis de producao, nem o estado actual da pre-publicacao no painel de publicacao. O procedimento documentado exige essas confirmacoes operacionais.
- O lint global do backend continua com divida anterior a esta versao: **4 771 erros e 257 avisos**, contra **6 473 erros e 277 avisos** na referencia principal. As alteracoes actuais nao introduzem falhas dirigidas, mas a verificacao global continua nao aprovada.
- Existe uma questao financeira que nao deve ser presumida: actualmente, uma nota de credito ligada a uma factura marcada como paga reduz o indicador de valor recebido, embora nao exista um registo autonomo de reembolso. O modelo actual tambem nao regista recebimentos e reembolsos de factura de forma individual. Sem uma regra contabilistica aprovada e um fluxo proprio para esses movimentos, nao e possivel certificar a separacao entre rectificacao documental, valor a receber, valor recebido e reembolso.
- A verificacao visual confirmou a identificacao textual e fiscal do emitente. O gerador de PDF nao recebe um logotipo grafico por empresa; por isso a presenca de logotipo nao pode ser certificada sem uma origem aprovada para esse activo.

### Estado

- Nao houve alteracao de dados, migracoes ou publicacao em producao nesta retoma. A `main` permanece sem alteracao.
- Os ficheiros temporarios de validacao visual foram removidos depois da inspeccao.
- A versao pode seguir para revisao tecnica da branch, mas a publicacao em producao deve permanecer suspensa ate a resolucao ou aceitacao formal dos bloqueios acima.

## Motor financeiro e preparacao tecnica - 29-11-2026

### Correcao financeira concluida

- Foi acrescentado um livro de movimentos financeiros, separado dos documentos fiscais. Cada movimento guarda empresa, cliente, documento, tipo, valor, data, motivo, referencia, utilizador responsavel e identificador unico da operacao.
- Recebimentos, reembolsos e compensacoes por credito sao agora movimentos distintos. Uma nota de credito rectifica o documento e o saldo comercial, mas nao reduz o valor efectivamente recebido sem existir um reembolso confirmado.
- A nota de debito aumenta o saldo comercial; a liquidacao posterior depende de um recebimento ou de uma compensacao de credito registada. A compensacao nao e apresentada como entrada de dinheiro.
- A reconciliacao documental e automatica dentro da aplicacao: ao criar ou anular uma nota, o saldo comercial e o estado do documento sao recalculados na mesma operacao. Nao foram criados nem inferidos recebimentos para documentos historicos sem movimentos; estes sao identificados para revisao financeira.
- Foram aplicados limites de valor, isolamento por empresa, controlo de cliente na compensacao, bloqueios transaccionais para concorrencia e idempotencia por identificador de operacao. Nao ha regra que converta automaticamente uma rectificacao em reembolso.

### Validacoes reais desta correcao

- TypeScript actual do backend e do frontend: aprovado.
- Lint dirigido dos ficheiros de negocio alterados e da interface financeira: **0 erros e 0 avisos**. A verificacao de espacos em branco do conjunto completo tambem foi aprovada.
- Build actual do backend e build optimizado do frontend foram executados novamente; foram gerados os artefactos finais de ambos os servicos, incluindo o identificador de build do frontend.
- Testes unitarios de factura e controlador: **22 de 22** aprovados. Testes de geracao de PDF: **13 de 13** aprovados. Testes de acesso da interface: **31 de 31** aprovados.
- A suite de integracao isolada de factura, nota de credito e nota de debito concluiu **5 de 5** verificacoes. O processo envolvente atingiu o limite de tempo depois de o executor de testes ter comunicado sucesso; a repeticao dirigida do novo cenario financeiro terminou com codigo de saida normal: **1 de 1** aprovado.
- O cenario financeiro cobriu factura pendente com credito, factura paga sem reembolso, reembolso parcial e total, recebimento parcial com nota de credito, debito pendente e liquidado, compensacao de credito, repeticao, excesso, concorrencia, isolamento por empresa e consistencia entre factura e painel. Incluiu tambem dois pedidos simultaneos com o mesmo identificador em facturas diferentes: so um foi confirmado e o outro recebeu uma rejeicao controlada.
- O lint global do backend continua a revelar divida anterior fora deste ambito: **4 473 erros e 258 avisos**. Nao foram desactivadas regras nem escondidos erros; a versao nao introduz falhas nos ficheiros alterados.

### Migracao e isolamento

- A migracao `20261128143000_invoice_financial_movements` e somente aditiva: cria os tipos e a tabela de movimentos, indices e relacoes restritivas. Nao contem `DROP`, `TRUNCATE`, apagamento, recálculo de facturas historicas nem alteracao de dados existentes.
- Prisma validou o schema e a migracao foi aplicada com sucesso numa base PostgreSQL temporaria, criada apenas para esta validacao em `127.0.0.1:55437`. A verificacao confirmou a migracao actual e as cinco relacoes esperadas.
- A instancia temporaria, os seus dados e o directorio do cluster foram encerrados e removidos depois dos testes. Nenhuma credencial, base de dados, migracao ou documento de producao foi utilizado ou alterado.

### Estado e bloqueios antes de producao

- A branch esta pronta para revisao tecnica da correcao financeira, nao para publicacao automatica em producao.
- Continua pendente uma validacao contabilistica e juridica da politica de indicadores apresentada ao utilizador, sobretudo para decidir como comunicar documentos historicos sem prova de recebimento e quando um reembolso deve ser confirmado externamente. A aplicacao nao inventa essa confirmacao.
- Continua pendente o acesso administrativo e autenticado a uma pre-publicacao com backend e PostgreSQL exclusivos de teste. O codigo impede que uma pre-publicacao sem configuracao valida use automaticamente o servico oficial.
- Antes de producao continuam obrigatorias as confirmacoes operacionais de copia de seguranca, reversao, variaveis, seguranca entre empresas, compatibilidade na base real e estado do deploy. A `main` e a producao permanecem inalteradas.

### Referencia remota e pre-publicacao

- Foi criado e enviado o commit `31f98c4` (`fix(financial): separate cash from invoice adjustments`) para `codex/fiscal-publication-20261119`. A referencia remota confirma esse mesmo commit; `74a65f1` continua incluido no seu historico.
- A referencia remota de `main` continua em `3cf02e2`; nao houve integracao, migracao nem deploy de producao.
- O estado do commit no GitHub terminou como `success`: as sete pre-publicacoes Vercel associadas terminaram com sucesso. O ambiente principal de preview desta branch e `https://fiscalidade-digital-onlj3xkpx-fiscalidade-digital.vercel.app`.
- A verificacao HTTP de `/login` recebeu o redireccionamento normal para a proteccao de acesso Vercel. A proteccao foi preservada e nao foi contornada. Sem sessao autenticada e sem a configuracao administrativa do backend isolado, a validacao funcional no ambiente publicado continua pendente e nao foram criados documentos nesse ambiente.

## Portoes finais de publicacao - 29-11-2026

### Evidencia confirmada nesta verificacao

- A pre-publicacao principal do commit `1de7e2e` esta **Ready** e declara como fonte a branch `codex/fiscal-publication-20261119` no mesmo commit. A `main` permanece em `3cf02e2`; nao houve integracao, migracao ou deploy de producao.
- As sete pre-publicacoes associadas ao commit `1de7e2e` terminaram com sucesso. O endereco principal desta verificacao e `https://fiscalidade-digital-rmh90x5a8-fiscalidade-digital.vercel.app`.
- A aplicacao de preview foi aberta atraves da proteccao normal. O ecran de entrada comunica uma indisponibilidade e a chamada de autenticacao devolve `503`, antes de qualquer sessao ou documento ser criado. A causa e a ausencia de uma ligacao valida para o backend isolado; o encaminhamento seguro bloqueou o pedido em vez de o dirigir ao servico oficial.
- O painel de configuracao da pre-publicacao esta acessivel, mas nao foi introduzido qualquer valor. Sem backend e base de dados exclusivos de teste, definir o encaminhamento seria inseguro e contrariaria o isolamento exigido.
- Existe um procedimento de migracao e reversao documentado em `docs/DEPLOY-MIGRACAO.md`, incluindo a recuperacao a partir de uma branch de seguranca. Esse procedimento nao substitui a prova de que a copia recuperavel existe e pode ser restaurada no ambiente real.

### Bloqueios que impedem a producao

- Falta autenticar os paineis do backend e da base de dados para confirmar uma copia recuperavel, a retencao aplicavel e um ensaio de restauracao numa branch isolada. Nenhuma credencial foi lida, exposta ou alterada.
- Falta criar ou apontar um backend de teste para uma PostgreSQL de teste e configurar apenas o ambiente de preview com a ligacao correspondente. Enquanto isso nao existir, o `503` controlado e o resultado correcto e seguro.
- Falta a validacao funcional publicada com a conta e a empresa ficticias depois de o ambiente isolado ficar operacional. Por essa razao nao se certificam ainda os fluxos publicados de factura, notas, recebimentos, reembolsos, compensacao, PDF, painel e relatorios.
- Mantem-se necessaria a decisao de um contabilista autorizado sobre a apresentacao dos documentos historicos sem prova de recebimento e sobre a confirmacao externa de reembolsos. O sistema nao cria movimentos financeiros retroactivos nem presume dinheiro recebido ou devolvido.

### Accao humana minima para desbloquear

1. Iniciar sessao manualmente, sem partilhar palavras-passe, no painel do backend e no painel PostgreSQL usados pela empresa.
2. Confirmar uma copia/branch recuperavel de producao e efectuar ou autorizar um ensaio de restauracao numa branch isolada; registar apenas identificadores, data e resultado, nunca credenciais ou dados de clientes.
3. Disponibilizar um backend e uma PostgreSQL exclusivamente de teste. Depois, configurar no ambiente **Preview** a ligacao desse backend e os segredos distintos de teste, mantendo a producao sem alteracoes.
4. Informar quando os paineis estiverem autenticados e o ambiente isolado estiver disponivel; a validacao funcional publicada podera entao ser concluida sem tocar na producao.

### Decisao de publicacao

- **Publicacao em producao suspensa.** A autorizacao condicional nao pode ser activada enquanto os quatro bloqueios acima nao tiverem evidencia verificavel. Esta suspensao preserva documentos historicos, dados de clientes, seguranca entre empresas e a reversibilidade da base de dados.
