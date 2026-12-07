# API de Autoridades do SISCOM

Documentação da API que permite ao conector do Muse pesquisar e atualizar
a Nominata de Autoridades do SISCOM — os cargos, postos e titulares usados
para chamar as autoridades em eventos do batalhão.

> **Unificada com a implementação do Maycon (decisão dele, 07/12/2026):**
> a API opera sobre AS COLEÇÕES DELE — `autoridades_config` (doc `main`)
> e `autoridades_entries` — e a tela dele (`AutoridadesDocumentView`)
> continua sendo a editora. Não existe coleção `autoridades` paralela nem
> documento-síntese: a API é só a camada de operação remota sobre os
> mesmos dados. O modelo, as categorias e a lista-padrão de 96 autoridades
> vêm de `src/modules/documentos/autoridadesData.ts` (fonte única).

> **Nada é gravado sem aprovação humana, e nada é aplicado
> automaticamente.** O fluxo é sempre: detectar a mudança por fonte
> oficial → avisar o Maycon no chat ("fulano mudou, posso alterar lá?")
> → só aplicar depois da aprovação explícita dele. Ver "Política de
> escrita" abaixo.

## Política de escrita — mostra antes de mudar

Decisão do Maycon em 07/12/2026, de martelo:

1. **Detectar** a mudança por fonte oficial (DOU Seção 2, Boletim do
   Exército, Noticiário do Exército/eb.mil.br, sites oficiais).
2. **Avisar no chat SISCOM** ("fulano mudou, posso alterar lá?"), com
   cargo, anterior, novo, data e fonte.
3. **Só aplicar depois da aprovação explícita dele**, comparando no
   lado do Muse → `apply` com os itens aprovados.

O endpoint `/apply` existe para gravar os itens APROVADOS, e só eles.
Ele nunca é chamado por conta própria, nunca roda sozinho numa rotina e
nunca aplica uma mudança só porque ela foi detectada. A verificação
diária (`autoridades-siscom-watch`) só observa e avisa; a escrita
sempre passa pelo Maycon.

## Autenticação

A API **não** usa login/senha nem token Firebase. Usa a **mesma chave
da API de Comandantes**, enviada no cabeçalho de todas as requisições:

```
X-Siscom-Api-Key: SUA_CHAVE_AQUI
```

- Sem a chave: `401`.
- Chave errada: `401`.
- `SISCOM_API_KEY` não configurada no servidor: `503`.
- Rate limit: 60 requisições/minuto por IP (o mesmo contador da API de
  Comandantes, em `server/commanderApiAuth.ts`).
- Sem a conta de serviço do Firebase configurada: `503`.

Não há variável nova: a chave é a mesma `SISCOM_API_KEY` e a conta de
serviço é a mesma `FIREBASE_SERVICE_ACCOUNT_JSON` da API de Comandantes.
Como gerar e cadastrar as duas está em `docs/api-comandantes.md`.

## Modelo de dados — AutoridadeEntry (o modelo do Maycon)

Cada documento em `autoridades_entries` tem exatamente estes campos
(mesmas chaves da regra `isValidAutoridadeEntry` em `firestore.rules`):

| Campo | Tipo | Descrição |
|---|---|---|
| `id` | string | `aut_001`…`aut_096` nos padrões; `aut_<ts>_<rnd>` nos novos |
| `category` | string | Rótulo da seção (ex.: `Generais de Brigada`) |
| `rank` | string | Posto, graduação ou cargo (ex.: `General de Exército`, `Desembargador`) |
| `name` | string | Nome completo (o padrão da lista usa MAIÚSCULAS) |
| `role` | string | Cargo/função (ex.: `Comandante de Operações Terrestres`) |
| `order` | number | Posição por antiguidade (1–5000; global, 1–96 nos padrões) |
| `sectionScope` | string | Sempre `siscom` |
| `updatedByUid` | string | Quem gravou por último (`siscom-connector` na API) |
| `updatedByName` | string | Nome de quem gravou (`Muse Connector` na API) |
| `updatedAt` | timestamp | Última atualização (server timestamp) |

O documento `autoridades_config/main` guarda `title`, `subtitle` e
`initialized` (se a lista já foi gravada no Firestore).

**O que a API NÃO grava no documento:** `source`, `sourceUrl` e
`confidence` são metadados do fluxo de aprovação (o conector pesquisa
com fonte e confiança, mostra ao Maycon e só aplica depois de aprovado),
mas o modelo `AutoridadeEntry` não tem esses campos — por isso eles
vivem no fluxo de aprovação (comparação no lado do Muse + `apply`) e na
resposta, não no documento. O registro
gravado carrega `updatedByName: 'Muse Connector'` como trilha de quem
mudou. Também não há `branch` (arma/quadro) nem campos de aniversário
no modelo de autoridade.

### Seções (categorias)

A categoria é o POSTO/graduação (e veterano quando for o caso). As
seções, na ordem de exibição, são as 7 da nominata + 2 criadas para os
comandantes de OM:

1. `Generais de Exército`
2. `Generais de Exército Veteranos`
3. `Generais de Divisão`
4. `Generais de Divisão Veteranos`
5. `Generais de Brigada`
6. `Generais de Brigada Veteranos`
7. `Autoridades Civis, Judiciário e Segurança Pública`
8. `Coronéis` (nova — para comandantes de OM coronéis, ex.: Manfra)
9. `Tenentes-Coronéis` (nova — para comandantes de OM tenentes-coronéis)

A entrada da API aceita o rótulo ou o slug antigo (`generais-brigada`,
`coroneis`, `civis-judiciario-seguranca` etc.). Dentro de cada seção, a
ordem é por `order` (antiguidade). Categorias personalizadas criadas na
tela aparecem depois das conhecidas, em ordem alfabética.

**Não existe seção "Comandantes de OM"** (correção do Maycon,
07/12/2026): cada comandante de OM entra na seção do POSTO dele, por
antiguidade. A centralização de "quem comanda qual OM" existe SÓ no
módulo de cartões de aniversário (`om_commanders`); na lista de
autoridades o que importa é quem são as autoridades e a antiguidade
delas, sem marcar quem é comandante de OM.

### Inicialização preguiçosa

Enquanto o Firestore não foi inicializado, a lista de 96 autoridades
existe só no código (`DEFAULT_AUTORIDADES_ENTRIES`, em
`autoridadesData.ts`). Nesse estado:

- `GET /api/autoridades` devolve os 96 padrões (`persisted: false`,
  `origem: 'defaults'`) + os espelhos de comandantes de OM.
- A comparação usa os padrões como base — então uma correção (ex.:
  o nome errado do Nigri) aparece como `update`, e não como `new`.
- O primeiro `apply` grava a linha de base completa — os 96 padrões
  com as correções e os novos itens aprovados — e marca
  `autoridades_config/main.initialized = true` (igual ao comportamento
  da tela, em `autoridadesService.saveAutoridadeEntry`).

Depois que há documentos gravados, só eles valem: a comparação usa
os documentos como base e o `apply` grava só os itens aprovados.

## Endpoints

### GET /api/autoridades[?category=...]

Lista as autoridades, ordenadas como na tela (categoria, `order`,
nome), incluindo os espelhos de comandantes de OM (ver "Cobertura de
Comandantes de OM" abaixo).

Resposta `200`:

```json
{
  "config": { "title": "NOMINATA DE AUTORIDADES", "subtitle": "…", "initialized": true },
  "initialized": true,
  "autoridades": [
    {
      "id": "aut_004",
      "name": "KLEBER NUNES DE VASCONCELLOS",
      "rank": "General de Exército",
      "role": "Comandante de Operações Terrestres",
      "category": "Generais de Exército",
      "order": 4,
      "sectionScope": "siscom",
      "updatedByUid": "…",
      "updatedByName": "…",
      "updatedAt": "2026-12-07T…Z",
      "persisted": true,
      "origem": "autoridades"
    }
  ],
  "total": 98
}
```

- `origem` é metadado interno: `'autoridades'` (documento gravado),
  `'defaults'` (padrão do código — Firestore ainda não inicializado)
  ou `'om_commanders'` (espelho de um comandante de OM).
- `persisted: false` indica que o registro ainda não existe no
  Firestore (padrão ou espelho).
- Espelhos trazem ainda `omCommanderId` e `antiguidadePendente: true`
  (`order: null` — a posição por antiguidade não é conhecida).
- `?category=` aceita o rótulo (`Generais de Brigada`) ou o slug
  (`generais-brigada`); valor inválido → `400`.

### Comparação — no lado do Muse (não grava)

A comparação usa a função pura `compareAutoridades` (em
`server/autoridadeApi.ts`), com os candidatos e a lista atual obtida
por `GET /api/autoridades`. **Não grava nada** e não há endpoint de
preview no servidor (removido em 07/12/2026 para caber no limite de 12
funções do plano Hobby do Vercel).

Exemplo de candidato (mesmo objeto enviado depois ao `apply`):

```json
{ "name": "…", "rank": "…", "role": "…", "category": "Generais de Brigada", "order": 97, "source": "DOU, Decreto de 23/11/2026", "sourceUrl": "https://…", "confidence": "alta", "notes": "…" }
```

- Máximo 100 candidatos por vez.
- Campos obrigatórios: `name`, `role`, `category`, `source`.
  `rank` é opcional; `order` é opcional (num item novo, vira
  `maxOrder + 1`; numa atualização, quando ausente, a ordem existente
  é preservada); `confidence` padrão `media`.
- `category` aceita o rótulo ou o slug antigo.

Exemplo de item classificado:

```json
{
  "summary": { "new": 1, "update": 1, "unchanged": 0, "duplicate": 1 },
  "items": [
    { "candidate": { "…" : "…" }, "action": "new", "reason": "Autoridade e cargo ainda não cadastrados.", "suggestedOrder": 97 },
    { "candidate": { "…" : "…" }, "action": "update", "existingId": "aut_062", "existing": { "…" : "…" }, "reason": "Cargo já cadastrado (…). Dados divergentes.", "changedFields": ["name"] },
    { "candidate": { "…" : "…" }, "action": "duplicate", "existingId": "aut_062", "reason": "Mesmo nome já cadastrado (…). Cargo diferente do cadastrado — revisar manualmente antes de decidir." }
  ],
  "errors": []
}
```

Classificação (`action`):

| Ação | Significado |
|---|---|
| `new` | Autoridade e cargo ainda não cadastrados — criar. Inclui o caso do comandante espelhado de `om_commanders` com o mesmo nome: criar o registro próprio dele na lista (o espelho some na próxima leitura). Traz `suggestedOrder` (a ordem que o item ocuparia). |
| `update` | O cargo já existe com outro titular, ou os dados divergem — atualizar o registro `existingId`. |
| `unchanged` | Registro idêntico ao existente — nada a fazer. |
| `duplicate` | Mesmo nome em outro cargo (transferência ou homônimo) ou cargo repetido no lote — só um humano decide. O `apply` nunca grava um `duplicate`. |

Regras de identidade: o cargo (`role` normalizado) é a identidade do
registro em seções de titular único; nas seções de elenco (veteranos e
civis/judiciário/segurança pública), a identidade é (`role` + `name`),
porque várias pessoas compartilham o mesmo texto de função. Variação
de grafia do nome no mesmo cargo é tratada como o mesmo registro.

### POST /api/autoridades/apply

Grava SOMENTE os itens enviados — que devem ser os aprovados pelo
Maycon a partir da comparação no lado do Muse.

Corpo:

```json
{ "items": [ { "candidate": { "…" : "…" }, "action": "new" }, { "candidate": { "…" : "…" }, "action": "update", "existingId": "aut_062" } ], "actorName": "Muse Connector" }
```

- Máximo 100 itens por vez; corpo até 512 KB.
- `action` só aceita `new` ou `update`. `update` exige `existingId`.
- Antes de criar, cada item `new` é revalidado contra a lista atual
  (espelhos não contam — criar o registro próprio de um comandante
  espelhado é o objetivo): se virar duplicado, é ignorado (`skipped`)
  com erro.
- `update` de um espelho (`existingId` começando com `om:`) é
  recusado: a atualização do comandante vai pela API de Comandantes
  (`/api/commanders`).
- `update` de um padrão ainda não persistido (Firestore não
  inicializado) é dobrado na inicialização da linha de base.
- Se o Firestore ainda não foi inicializado, o apply grava a linha de
  base completa (96 padrões + itens aprovados) e marca `initialized =
  true`; a resposta traz `initialized: true` nesse caso.

Resposta `200`:

```json
{ "created": 2, "updated": 4, "skipped": 0, "initialized": true, "errors": [], "results": [ { "id": "aut_070", "action": "updated", "role": "Comandante da Base de Apoio Logístico", "name": "RODRIGO BORDEAUX MATTOS" } ] }
```

## Cobertura de Comandantes de OM

Todo comandante cadastrado no módulo de cartões de aniversário
(coleção `om_commanders`) aparece na lista de autoridades, na seção
do posto dele — mesmo sem documento próprio em
`autoridades_entries`. O `GET` faz essa união em tempo de leitura:

- Comandante já representado na lista pelo nome (ex.: Giovani Moretto
  como Comandante da 1ª RM, Montenegro como Comandante Militar do
  Leste) **não** gera espelho: o documento próprio dele vale.
- Os demais ganham um espelho: `id: "om:<id do comandante>"`,
  `role: "Comandante da/do <OM>"`, `order: null`,
  `antiguidadePendente: true`, `origem: "om_commanders"`.
- A antiguidade do espelho nunca é inventada: a posição dele dentro
  da seção fica para o Maycon decidir na tela (editando a ordem do
  registro depois que ele é criado).
- Posto sem seção conhecida (ex.: Major) não gera espelho.

A fonte da verdade dos comandantes continua sendo `om_commanders`:
a troca de titular de uma OM vai pela API de Comandantes
(`/api/commanders`) e aparece na lista de autoridades na próxima
leitura, pelo espelho.

## Seed inicial — delta contra os padrões

Arquivo: `server/autoridades-seed.json`. São 6 itens no formato do
`apply` (`{ candidate, action, existingId }`), como DELTA contra os
padrões do Maycon — não uma lista completa:

| # | Ação | Registro | Correção |
|---|---|---|---|
| 1 | update `aut_006` | RICARDO JOSÉ NIGRI | Nome: o padrão traz "JOSÉ RICARDO NIGRI" (DOU, Decreto de 31/03/2026) |
| 2 | update `aut_033` | GIOVANI MORETTO | Nome: o padrão traz "GIOVANNI MORETTO" (DOU Seção 2, 30/09/2026) |
| 3 | update `aut_062` | VINÍCIUS GONÇALVES SOUZA | Cargo: virou Diretor de Fiscalização de Produtos Controlados (DOU, Decreto de 23/11/2026) |
| 4 | update `aut_070` | RODRIGO BORDEAUX MATTOS | Cargo: virou Comandante da Base de Apoio Logístico (DOU, Decreto de 23/11/2026) |
| 5 | new | PEDRO AIRES PEREIRA JUNIOR | General de Brigada, Comandante da Brigada de Infantaria Paraquedista (DOU, Decreto de 23/11/2026) |
| 6 | new | ALBERTO DANÚBIO MANFRA JÚNIOR | Coronel, Comandante do 25º Batalhão de Infantaria Paraquedista |

Como aplicar (depois da aprovação do Maycon):

1. Comparar os 6 `candidate` com a lista (GET `/api/autoridades`) no
   lado do Muse. Classificação esperada: itens 1 e 2 → `update`; item 3 →
   `duplicate` (o nome Vinícius já existe em outro cargo — a decisão
   aprovada é `update aut_062`); item 4 → `update` apontando
   `aut_062` (o cargo ainda está com o Vinícius no retrato) — a
   resolução aprovada é `update aut_070`, e NÃO `aut_062`: o item 3
   tira o Vinícius do cargo primeiro e o item 4 coloca o Bordeaux no
   lugar; itens 5 e 6 → `new`.
2. Enviar os 6 itens aprovados (neste formato, com `action` e
   `existingId`, **na ordem do arquivo**) ao `POST
   /api/autoridades/apply`.
3. Conferir com `GET /api/autoridades` e na tela de Autoridades.

**O seed NÃO é aplicado automaticamente** — só o arquivo + estas
instruções. Se o Firestore ainda não foi inicializado, o apply grava
a linha de base completa (96 padrões com estas correções + os 2
novos); se já foi, grava só os 6 itens.

**Pendente para o Maycon decidir:** a posição por antiguidade
(`order`) de Pedro Aires Pereira Junior (Generais de Brigada) e de
Alberto Danúbio Manfra Júnior (Coronéis) dentro das seções deles —
os dois entram no fim da seção (`maxOrder + 1`) e ele reposiciona na
tela quando souber a antiguidade certa.

## Espelhos no Express (desenvolvimento local)

`server.ts` espelha os dois endpoints (`GET /api/autoridades` e `POST
/api/autoridades/apply`) com a mesma autenticação e os mesmos limites
das funções serverless em `api/autoridades/*`. As rotas estão em
`vercel.json`.

## Testes

Funções puras em `server/autoridadeApi.ts`, testadas em
`server/autoridadeApi.test.ts` (rodar com
`npx tsx server/autoridadeApi.test.ts`): validação (incl. rótulo/slug
de categoria e rejeição de `comandantes-om`), normalização/dedup
(titular único e elenco), categoria por posto, defaults do Maycon
(96 itens, ids e os 4 erros que o seed corrige), ordenação igual à da
tela, espelho de `om_commanders`, todos os ramos do compare (incl.
candidato igual ao espelho → `new`, e correção de nome no default →
`update`), validação do seed como delta, auth e rate limit. A gravação
real (apply) não é testável sem Firestore — igual à API de
Comandantes — e depende da conta de serviço.

## Arquivos

- `server/autoridadeApi.ts` — lógica pura (validação, dedup, compare,
  leitura, apply) sobre `autoridades_config` / `autoridades_entries`.
- `server/autoridadeApi.test.ts` — testes das funções puras.
- `server/autoridades-seed.json` — delta inicial (6 itens).
- `api/autoridades/index.ts` — GET (lista).
- `api/autoridades/apply.ts` — POST (grava só os itens aprovados).
- `server.ts` — espelhos Express dos dois endpoints.
- `vercel.json` — entradas `api/autoridades/*`.
- `src/modules/documentos/autoridadesData.ts` — modelo, categorias e
  padrões do Maycon (fonte única; a API importa daqui).
- `src/modules/documentos/autoridadesService.ts` — serviço do cliente
  (a tela continua sendo a editora).
- `src/modules/documentos/AutoridadesDocumentView.tsx` — tela de
  Autoridades (editora).
- `firestore.rules` — regras `autoridades_config` /
  `autoridades_entries` (do Maycon; a API não adiciona regras — o
  Admin SDK ignora as regras e a validação acontece no servidor).
