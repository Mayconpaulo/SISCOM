# API de Comandantes do SISCOM

Documentação da API que permite ao conector do Muse pesquisar e atualizar
informações públicas de comandantes de Organizações Militares (OM) do
Exército Brasileiro — especialmente datas de aniversário — no Firestore do
SISCOM (coleção `om_commanders`).

> **Nada é gravado sem aprovação humana.** O fluxo é sempre:
> comparação no lado do Muse (sem gravar) → aprovação do Maycon →
> apply (grava só os itens aprovados).
>
> Não existe mais endpoint de preview no servidor (removido em
> 07/12/2026 para caber no limite de 12 funções do plano Hobby do
> Vercel): a comparação é feita no lado do Muse, a partir da lista
> (GET), com a mesma função pura `compareCommanders` do servidor.

## Autenticação

A API **não** usa login/senha nem token Firebase. Usa uma chave própria do
conector, enviada no cabeçalho de todas as requisições:

```
X-Siscom-Api-Key: SUA_CHAVE_AQUI
```

- Sem a chave: `401`.
- Chave errada: `401`.
- `SISCOM_API_KEY` não configurada no servidor: `503`.
- Rate limit: 60 requisições/minuto por IP (além do limite geral de `/api`).
- Sem a conta de serviço do Firebase configurada: `503`.

### Como gerar a `SISCOM_API_KEY`

No terminal, gere uma chave aleatória e guarde-a em local seguro:

```bash
openssl rand -hex 32
```

Cadastre o valor gerado como variável de ambiente `SISCOM_API_KEY` no
projeto da Vercel (Settings → Environment Variables, ambiente Production).
**Nunca commite o valor no repositório** — o `.env.example` traz só o nome
vazio.

### Como criar a conta de serviço do Firebase

A API lê e grava no Firestore pelo Firebase Admin SDK, que precisa de uma
conta de serviço (o servidor não usa as credenciais de usuário do app):

1. No Console do Firebase, abra o projeto do SISCOM →
   **Configurações do projeto → Contas de serviço**.
2. Clique em **Gerar nova chave privada** e baixe o arquivo JSON.
3. No projeto da Vercel, cadastre a variável
   `FIREBASE_SERVICE_ACCOUNT_JSON` com o conteúdo do JSON — pode ser o
   JSON puro ou o mesmo JSON codificado em base64.
4. Dê à conta de serviço o papel mínimo necessário no Google Cloud
   (ex.: **Cloud Datastore User**, que permite ler/escrever no Firestore).
   Se o projeto já tiver uma conta com esse papel, reutilize-a em vez de
   criar outra.
5. **Nunca commite o JSON** nem o cole em chats, documentos ou issues.

Detalhes técnicos: o projeto do SISCOM usa o banco de dados Firestore
**não-padrão** configurado no `firebase-applet-config.json`; o servidor
(`server/firestoreAdmin.ts`) já aponta para esse banco explicitamente.
Nada disso precisa ser configurado de novo — só as duas variáveis acima.

## Endpoints

Base: `https://siscomps.vercel.app` (em dev local, o endereço do `server.ts`).

### GET /api/commanders — listar

Lista os comandantes cadastrados (`sectionScope: comsoc`), ordenados por
mês/dia de aniversário e OM.

```
GET /api/commanders
GET /api/commanders?month=12
```

Resposta `200`:

```json
{
  "commanders": [
    {
      "id": "cmd_m1abc_xyz123",
      "fullName": "Pedro Aires Pereira Junior",
      "rank": "Gen Bda",
      "branch": "Inf",
      "birthDay": 29,
      "birthMonth": 12,
      "birthYear": 1974,
      "omName": "Brigada de Infantaria Paraquedista",
      "sectionScope": "comsoc",
      "createdByUid": "siscom-connector",
      "createdByName": "Muse Connector",
      "updatedByUid": "siscom-connector",
      "updatedByName": "Muse Connector",
      "createdAt": "2026-12-07T12:00:00.000Z",
      "updatedAt": "2026-12-07T12:00:00.000Z",
      "source": "Câmara Municipal de Caçapava",
      "sourceUrl": "https://www.camaracacapava.sp.gov.br/noticia/534/...",
      "confidence": "alta",
      "verifiedAt": "2026-12-07T12:00:00.000Z",
      "updatedVia": "muse-connector"
    }
  ],
  "total": 1
}
```

### Comparação — no lado do Muse (não grava)

A comparação usa a função pura `compareCommanders` (em
`server/commanderApi.ts`), com os candidatos pesquisados e a lista
atual obtida por `GET /api/commanders`. **Não grava nada** e não há
endpoint de preview no servidor.

Classificação de cada candidato: `new`, `update`, `unchanged` ou
`duplicate` (ver "Regra de deduplicação" abaixo), com `existingId`,
`reason` e `changedFields` quando aplicável, além de `summary` com os
totais. Candidatos inválidos (ex.: sem dia/mês de aniversário) são
rejeitados com o motivo, sem entrar na lista de itens.

Exemplo de candidato (mesmo objeto enviado depois ao `apply`):

```json
{
  "fullName": "Pedro Aires Pereira Junior",
  "rank": "Gen Bda",
  "branch": "Inf",
  "birthDay": 29,
  "birthMonth": 12,
  "birthYear": 1974,
  "omName": "Brigada de Infantaria Paraquedista",
  "source": "Câmara Municipal de Caçapava",
  "sourceUrl": "https://www.camaracacapava.sp.gov.br/noticia/534/...",
  "confidence": "alta"
}
```

Exemplo de item classificado:

```json
{
  "candidate": { "...": "dados enviados" },
  "action": "update",
  "existingId": "cmd_m1abc_xyz123",
  "existing": { "...": "registro atual" },
  "reason": "OM já cadastrada (Brigada de Infantaria Paraquedista — ...). Dados divergentes.",
  "changedFields": ["birthDay", "birthMonth", "birthYear", "source", "confidence"]
}
```

### POST /api/commanders/apply — gravar os aprovados

Grava **somente** os itens enviados — que devem ser os aprovados pelo
usuário a partir da comparação no lado do Muse.

```bash
curl -X POST https://siscomps.vercel.app/api/commanders/apply \
  -H "X-Siscom-Api-Key: SUA_CHAVE_AQUI" \
  -H "Content-Type: application/json" \
  -d '{
    "actorName": "Maycon",
    "items": [
      {
        "candidate": { "...": "mesmo objeto comparado" },
        "action": "update",
        "existingId": "cmd_m1abc_xyz123"
      }
    ]
  }'
```

Resposta `200`:

```json
{
  "created": 0,
  "updated": 1,
  "skipped": 0,
  "errors": [],
  "results": [
    { "id": "cmd_m1abc_xyz123", "action": "updated", "omName": "Brigada de Infantaria Paraquedista", "fullName": "Pedro Aires Pereira Junior" }
  ]
}
```

## Campos

| Campo | Obrigatório | Regra |
|---|---|---|
| `fullName` | sim | 1–160 caracteres |
| `omName` | sim | 1–180 caracteres |
| `rank` | não | até 60 caracteres |
| `branch` | não | até 80 caracteres |
| `birthDay` | sim | 1–31, dia válido no mês |
| `birthMonth` | sim | 1–12 |
| `birthYear` | não | 0 (desconhecido) ou 1900–2100 |
| `source` | sim | 1–200 caracteres (ex.: "DOU Seção 2, 24/11/2026") |
| `sourceUrl` | não | URL `https`, até 500 caracteres |
| `confidence` | não | `alta`, `media` ou `baixa` (padrão: `media`) |
| `notes` | não | até 500 caracteres (não é gravado; só contextualiza a comparação) |

Campos gravados pelo servidor em cada registro: `source`, `sourceUrl`,
`confidence`, `verifiedAt` (data/hora da verificação) e
`updatedVia: "muse-connector"`. Registros criados recebem
`createdByUid: "siscom-connector"`, `createdByName: "Muse Connector"` e
id no padrão `cmd_<timestamp-base36>_<aleatório>`.

### Data de aniversário desconhecida

**Não é gravada.** Um candidato sem dia e mês válidos é rejeitado na
comparação e no apply com erro explicando o motivo. A API nunca completa a
data com 0, nunca usa a data de outra pessoa e nunca "adivinha" — a
informação fica como **não localizada** até existir uma fonte confiável.

## Regra de deduplicação

A mesma lógica do cliente (`findDuplicateCommander`, em
`src/modules/cartoes/aniversario/commanderTypes.ts`), reaplicada no
servidor:

1. **Nome completo exato** já cadastrado;
2. **Sobreposição forte de tokens do nome** (2+ tokens) + mesma OM ou
   mesmo aniversário;
3. **Mesma OM exata** (troca de comandante ou variação de grafia).

Classificação na comparação:

| Situação | Ação |
|---|---|
| Nenhum duplicado | `new` — cria um registro novo |
| Duplicado na **mesma OM**, algum campo diferente | `update` — atualiza o registro da OM (troca de comandante vira atualização, não registro novo) |
| Duplicado na **mesma OM**, tudo igual | `unchanged` — nada a fazer |
| Duplicado em **outra OM** (mesmo nome / nome semelhante) | `duplicate` — pode ser transferência ou homônimo; só um humano decide. O apply **nunca** grava esse item |
| Mesma OM repetida no mesmo lote | `duplicate` — só o primeiro item do lote é considerado |

O `apply` revalida duplicados antes de criar: se o registro apareceu
entre a comparação e o apply (ou no mesmo lote), o item é ignorado
(`skipped`) com erro, e nada é criado em duplicidade. Atualizações
preservam `id`, `sectionScope`, `createdBy*`, `createdAt`,
`customCardConfigJson`, `agendaEventId` e `agendaCardAttachmentId`.

## O que NÃO é gravado sem aprovação

- Nenhum comandante novo ou alterado: a comparação não escreve no banco.
- O `apply` só grava os itens que o usuário aprovou e enviou.
- Itens classificados como `duplicate` ou `unchanged` não são aceitos
  pelo `apply` como criação — o servidor os ignora.
- A API não apaga registros e não sincroniza aniversários com a Agenda
  (a sincronização com a Agenda continua sendo feita pelo cliente, no
  cadastro manual — ver limitação abaixo).

## Erros comuns

| Status | Significado |
|---|---|
| `400` | Corpo inválido, lista vazia, mais de 100 itens, mês inválido |
| `401` | Chave de API ausente ou inválida |
| `405` | Método não permitido na rota |
| `429` | Muitas requisições seguidas (60/min por IP) |
| `500` | Falha interna ao ler/gravar no Firestore |
| `503` | `SISCOM_API_KEY` ou conta de serviço não configurada no servidor |

## O que ainda falta para ir ao ar

1. **Criar a conta de serviço** no Firebase Console e cadastrar
   `FIREBASE_SERVICE_ACCOUNT_JSON` na Vercel (ver seção de autenticação).
2. **Gerar e cadastrar a `SISCOM_API_KEY`** na Vercel.
3. **Deploy**: aplicar este patch na branch `main` e fazer o deploy na
   Vercel (o deploy é automático a cada push na `main`).
4. **Teste com 1 registro**: com as variáveis configuradas, chamar
   `GET /api/commanders` (deve listar os atuais), depois comparar
   1 comandante já conhecido no lado do Muse e conferir a
   classificação, e só então `apply` com 1 item aprovado. Conferir no SISCOM se o registro
   apareceu/atualizou corretamente, com fonte e confiança.
5. **Salvar o conector reutilizável** no Muse (`custom.siscom`), apontando
   para `https://siscomps.vercel.app/api/commanders/*` com a chave — só
   depois do teste do passo 4.

## Limitações conhecidas

- A gravação real **não foi testada ao vivo** nesta implementação, por
  falta da conta de serviço (não criada, por segurança).
- A API **não sincroniza aniversários com a Agenda** do SISCOM: o
  cadastro manual pelo cliente cria o evento de aniversário na Agenda
  (`agendaEventId`); registros criados pela API ficam com
  `agendaEventId` vazio até que essa sincronização seja implementada
  (próximo passo sugerido).
- As regras do Firestore (`firestore.rules`) foram atualizadas para
  aceitar os campos novos, mas o Admin SDK ignora as regras — elas valem
  para o cliente (navegador) quando ele lê/edita esses registros.
- O rate limit é por IP e em memória: em serverless, cada instância tem
  seu próprio contador.
