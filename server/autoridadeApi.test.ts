/**
 * Testes das funções puras da API de Autoridades (sem Firestore, sem
 * Express/Vercel). Rodar com: npx tsx server/autoridadeApi.test.ts
 *
 * Espelha a cobertura dos testes da API de Comandantes: validação,
 * normalização/dedup, todos os ramos do compare, categoria por posto,
 * espelho de om_commanders (cobertura por posto, sem seção de
 * comandantes de OM), mapeamento para o modelo AutoridadeEntry do Maycon,
 * seed como delta, auth e rate limit.
 *
 * A gravação real (applyAutoridades) NÃO é testável aqui — igual à API
 * de Comandantes — porque depende do Firestore (conta de serviço).
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AUTORIDADE_CATEGORY_LABELS,
  categoriaPorPosto,
  compareAutoridades,
  compareAutoridadesForDisplay,
  findDuplicateAutoridade,
  mergeOmCommandersIntoAutoridades,
  normalizeCategory,
  normalizeCompareKey,
  toMirroredAutoridadeRecord,
  toRecordFromDefault,
  validateAutoridadeInput,
  type AutoridadeRecord,
  type AutoridadeResearchInput,
} from './autoridadeApi.js';
import {
  DEFAULT_AUTORIDADES_ENTRIES,
} from '../src/modules/documentos/autoridadesData.js';
import {
  type CommanderRecord,
} from './commanderApi.js';
import {
  checkCommanderApiRateLimit,
  verifyCommanderApiKey,
} from './commanderApiAuth.js';

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean): void {
  if (cond) {
    passed++;
    console.log(`  ok — ${name}`);
  } else {
    failed++;
    console.log(`  FALHOU — ${name}`);
  }
}

function baseInput(overrides: Partial<AutoridadeResearchInput> = {}): AutoridadeResearchInput {
  return {
    name: 'RODRIGO BORDEAUX MATTOS',
    rank: 'General de Brigada',
    role: 'Comandante da Base de Apoio Logístico',
    category: 'Generais de Brigada',
    source: 'DOU, Decreto de 23/11/2026',
    confidence: 'alta',
    ...overrides,
  };
}

function baseRecord(overrides: Partial<AutoridadeRecord> = {}): AutoridadeRecord {
  return {
    id: 'aut_062',
    name: 'VINÍCIUS GONÇALVES SOUZA',
    rank: 'General de Brigada',
    role: 'Comandante da Base de Apoio Logístico',
    category: 'Generais de Brigada',
    order: 62,
    sectionScope: 'siscom',
    updatedByUid: 'siscom-connector',
    updatedByName: 'Muse Connector',
    updatedAt: '2026-12-07T12:00:00.000Z',
    persisted: true,
    origem: 'autoridades',
    ...overrides,
  };
}

function baseCommander(overrides: Partial<CommanderRecord> = {}): CommanderRecord {
  return {
    id: 'cmd_teste_1',
    fullName: 'Pedro Aires Pereira Junior',
    rank: 'Gen Bda',
    branch: '',
    birthDay: 29,
    birthMonth: 12,
    birthYear: 1974,
    omName: 'Brigada de Infantaria Paraquedista',
    customCardConfigJson: '',
    agendaEventId: '',
    agendaCardAttachmentId: '',
    sectionScope: 'comsoc',
    createdByUid: 'siscom-connector',
    createdByName: 'Muse Connector',
    updatedByUid: 'siscom-connector',
    updatedByName: 'Muse Connector',
    createdAt: '2026-12-07T12:00:00.000Z',
    updatedAt: '2026-12-07T12:00:00.000Z',
    source: 'Comandantes OM (om_commanders)',
    confidence: 'alta',
    verifiedAt: '2026-12-07T12:00:00.000Z',
    updatedVia: 'muse-connector',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------
console.log('validação:');
{
  const v = validateAutoridadeInput(baseInput());
  check('entrada válida aceita (confiança alta)', v.ok === true);
  if (v.ok) check('confiança preservada quando informada', v.input.confidence === 'alta');

  const noSource = validateAutoridadeInput(baseInput({ source: '' }));
  check('sem fonte → erro', !noSource.ok);

  const noName = validateAutoridadeInput(baseInput({ name: '   ' }));
  check('sem nome → erro', !noName.ok);

  const noRole = validateAutoridadeInput(baseInput({ role: '' }));
  check('sem função → erro', !noRole.ok);

  const oldCategory = validateAutoridadeInput(
    baseInput({ category: 'comandantes-om' as never })
  );
  check('categoria "comandantes-om" rejeitada (não existe mais)', !oldCategory.ok);

  const slugCategory = validateAutoridadeInput(baseInput({ category: 'generais-brigada' as never }));
  check('slug "generais-brigada" aceito e normalizado para o rótulo', slugCategory.ok === true && (slugCategory.ok ? slugCategory.input.category : '') === 'Generais de Brigada');

  const colonel = validateAutoridadeInput(baseInput({ category: 'Coronéis' }));
  check('categoria "Coronéis" aceita', colonel.ok === true);

  const ltColonel = validateAutoridadeInput(baseInput({ category: 'Tenentes-Coronéis' }));
  check('categoria "Tenentes-Coronéis" aceita', ltColonel.ok === true);

  const badConfidence = validateAutoridadeInput(
    baseInput({ confidence: 'certíssima' as never })
  );
  check('confiança inválida → erro', !badConfidence.ok);

  const httpUrl = validateAutoridadeInput(
    baseInput({ sourceUrl: 'http://exemplo.com/doc.pdf' })
  );
  check('sourceUrl http (não https) → erro', !httpUrl.ok);

  const httpsUrl = validateAutoridadeInput(
    baseInput({ sourceUrl: 'https://exemplo.com/doc.pdf' })
  );
  check('sourceUrl https aceita', httpsUrl.ok === true);

  const badCategory = validateAutoridadeInput(baseInput({ category: 'Generais' as never }));
  check('categoria ambígua "Generais" → erro', !badCategory.ok);

  const majorSection = validateAutoridadeInput(
    baseInput({ rank: 'Major', category: 'Majores' })
  );
  check(
    'nova seção "Majores" aceita',
    majorSection.ok === true && (majorSection.ok ? majorSection.input.category : '') === 'Majores'
  );

  const capSlug = validateAutoridadeInput(
    baseInput({ rank: 'Capitão', category: 'capitaes' })
  );
  check(
    'slug "capitaes" aceito e normalizado para "Capitães"',
    capSlug.ok === true && (capSlug.ok ? capSlug.input.category : '') === 'Capitães'
  );

  const autoFromRank = validateAutoridadeInput(
    baseInput({ rank: '1º Tenente', category: '' })
  );
  check(
    'categoria vazia derivada automaticamente do posto ("1º Tenente" → "Primeiros-Tenentes")',
    autoFromRank.ok === true &&
      (autoFromRank.ok ? autoFromRank.input.category : '') === 'Primeiros-Tenentes'
  );

  const customSection = validateAutoridadeInput(
    baseInput({ rank: 'Adido Militar', category: 'Adidos Militares' })
  );
  check(
    'seção personalizada válida aceita',
    customSection.ok === true &&
      (customSection.ok ? customSection.input.category : '') === 'Adidos Militares'
  );

  const tooLongCategory = validateAutoridadeInput(
    baseInput({ category: 'A'.repeat(121) })
  );
  check('categoria acima de 120 caracteres → erro', !tooLongCategory.ok);

  const badOrder = validateAutoridadeInput(baseInput({ order: 0 }));
  check('order 0 → erro', !badOrder.ok);

  const goodOrder = validateAutoridadeInput(baseInput({ order: 97 }));
  check('order 97 aceita', goodOrder.ok === true && (goodOrder.ok ? goodOrder.input.order : 0) === 97);

  // Compat: entrada no formato antigo (fullName/funcao) ainda é aceita.
  const legacy = validateAutoridadeInput({
    fullName: 'Fulano de Tal',
    funcao: 'Cargo Qualquer',
    category: 'generais-brigada',
    source: 'DOU',
  });
  check('formato antigo (fullName/funcao) aceito', legacy.ok === true);
}

// ---------------------------------------------------------------------------
// Categorias (rótulos hierárquicos + slugs + novas seções)
// ---------------------------------------------------------------------------
console.log('categorias:');
{
  check(
    'rótulo "Generais de Brigada" normaliza para ele mesmo',
    normalizeCategory('Generais de Brigada') === 'Generais de Brigada'
  );
  check(
    'slug "coroneis" normaliza para "Coronéis"',
    normalizeCategory('coroneis') === 'Coronéis'
  );
  check(
    'slug "majores" normaliza para "Majores"',
    normalizeCategory('majores') === 'Majores'
  );
  check(
    'slug "capitaes" normaliza para "Capitães"',
    normalizeCategory('capitaes') === 'Capitães'
  );
  check(
    'variante "1º Tenentes" normaliza para "Primeiros-Tenentes"',
    normalizeCategory('1º Tenentes') === 'Primeiros-Tenentes'
  );
  check(
    'slug "civis-judiciario-seguranca" normaliza para o rótulo civil',
    normalizeCategory('civis-judiciario-seguranca') === 'Autoridades Civis, Judiciário e Segurança Pública'
  );
  check('categoria ambígua "Generais" → null', normalizeCategory('Generais') === null);
  check('categoria proibida "comandantes-om" → null', normalizeCategory('comandantes-om') === null);
  check('nova seção personalizada válida aceita', normalizeCategory('Corpo Diplomático') === 'Corpo Diplomático');
  check(
    'seções hierárquicas incluem Generais, Coronéis, Tenentes-Coronéis, Majores, Capitães e nunca Comandantes de OM',
    AUTORIDADE_CATEGORY_LABELS.includes('Coronéis') &&
      AUTORIDADE_CATEGORY_LABELS.includes('Tenentes-Coronéis') &&
      AUTORIDADE_CATEGORY_LABELS.includes('Majores') &&
      AUTORIDADE_CATEGORY_LABELS.includes('Capitães') &&
      AUTORIDADE_CATEGORY_LABELS.includes('Primeiros-Tenentes') &&
      !AUTORIDADE_CATEGORY_LABELS.includes('Comandantes de OM' as never)
  );
}

// ---------------------------------------------------------------------------
// Normalização e dedup
// ---------------------------------------------------------------------------
console.log('normalização/dedup:');
{
  check(
    'normalizeCompareKey tira acento e caixa',
    normalizeCompareKey('Vinícius Gonçalves SOUZA') === 'vinicius goncalves souza'
  );

  const existing = [baseRecord()];
  const sameRole = findDuplicateAutoridade(baseInput(), existing);
  check(
    'mesmo cargo, outro titular → mesmo registro',
    sameRole?.autoridade.id === 'aut_062'
  );

  const otherRole = findDuplicateAutoridade(
    baseInput({
      name: 'VINÍCIUS GONÇALVES SOUZA',
      role: 'Diretor de Fiscalização de Produtos Controlados',
    }),
    existing
  );
  check(
    'mesmo nome em outro cargo → duplicado (razão cita o cargo cadastrado)',
    otherRole !== null &&
      otherRole.autoridade.id === 'aut_062' &&
      otherRole.reason.includes('Comandante da Base de Apoio Logístico')
  );

  const roster = [
    baseRecord({
      id: 'aut_vet_1',
      name: 'ENZO MARTINS PERI',
      role: 'Antigo e Eterno Comandante do Exército',
      category: 'Generais de Exército Veteranos',
      order: 9,
    }),
  ];
  check(
    'elenco: mesmo texto de função, outro nome → NÃO é duplicado',
    findDuplicateAutoridade(
      baseInput({
        name: 'JÚLIO CÉSAR ARRUDA',
        role: 'Antigo e Eterno Comandante do Exército',
        category: 'Generais de Exército Veteranos',
      }),
      roster
    ) === null
  );
  check(
    'elenco: mesmo texto de função + mesmo nome → duplicado',
    findDuplicateAutoridade(
      baseInput({
        name: 'ENZO MARTINS PERI',
        role: 'Antigo e Eterno Comandante do Exército',
        category: 'Generais de Exército Veteranos',
      }),
      roster
    ) !== null
  );

  check(
    'nome semelhante + mesmo cargo → mesmo registro',
    findDuplicateAutoridade(
      baseInput({ name: 'Vinicius Goncalves de Souza' }),
      existing
    ) !== null
  );
}

// ---------------------------------------------------------------------------
// Categoria por posto (correção do Maycon: sem seção de comandantes de OM)
// ---------------------------------------------------------------------------
console.log('categoriaPorPosto:');
{
  check("Gen Ex → 'Generais de Exército'", categoriaPorPosto('Gen Ex') === 'Generais de Exército');
  check("Gen Div → 'Generais de Divisão'", categoriaPorPosto('Gen Div') === 'Generais de Divisão');
  check("Gen Bda → 'Generais de Brigada'", categoriaPorPosto('Gen Bda') === 'Generais de Brigada');
  check("Cel → 'Coronéis'", categoriaPorPosto('Cel') === 'Coronéis');
  check("TC → 'Tenentes-Coronéis'", categoriaPorPosto('TC') === 'Tenentes-Coronéis');
  check("Major → 'Majores'", categoriaPorPosto('Major') === 'Majores');
  check("Maj → 'Majores'", categoriaPorPosto('Maj') === 'Majores');
  check("Capitão → 'Capitães'", categoriaPorPosto('Capitão') === 'Capitães');
  check("Cap → 'Capitães'", categoriaPorPosto('Cap') === 'Capitães');
  check("1º Ten → 'Primeiros-Tenentes'", categoriaPorPosto('1º Ten') === 'Primeiros-Tenentes');
  check("2º Tenente → 'Segundos-Tenentes'", categoriaPorPosto('2º Tenente') === 'Segundos-Tenentes');
  check("Subtenente → 'Subtenentes'", categoriaPorPosto('Subtenente') === 'Subtenentes');
  check("Major-Brigadeiro do Ar → 'Generais de Divisão' (não Majores)", categoriaPorPosto('Major-Brigadeiro do Ar') === 'Generais de Divisão');
  check("Tenente Brigadeiro do Ar → 'Generais de Exército' (não Tenentes)", categoriaPorPosto('Tenente Brigadeiro do Ar') === 'Generais de Exército');
  check(
    "'General de Brigada' (extenso) → 'Generais de Brigada'",
    categoriaPorPosto('General de Brigada') === 'Generais de Brigada'
  );
  check(
    "'Tenente-Coronel' (extenso) → 'Tenentes-Coronéis'",
    categoriaPorPosto('Tenente-Coronel') === 'Tenentes-Coronéis'
  );
  check("posto desconhecido → null (sem espelho)", categoriaPorPosto('Assessor Especial') === null);
  check("posto vazio → null", categoriaPorPosto('') === null);
}

// ---------------------------------------------------------------------------
// Defaults do Maycon (base da lista quando o Firestore não foi inicializado)
// ---------------------------------------------------------------------------
console.log('defaults:');
{
  check('DEFAULT_AUTORIDADES_ENTRIES tem 96 itens', DEFAULT_AUTORIDADES_ENTRIES.length === 96);
  check(
    'ids dos padrões são aut_001..aut_096',
    DEFAULT_AUTORIDADES_ENTRIES[0].id === 'aut_001' &&
      DEFAULT_AUTORIDADES_ENTRIES[95].id === 'aut_096'
  );
  check(
    'aut_006 ainda traz o nome errado (o seed corrige)',
    DEFAULT_AUTORIDADES_ENTRIES[5].name === 'JOSÉ RICARDO NIGRI'
  );
  check(
    'aut_033 ainda traz o nome errado (o seed corrige)',
    DEFAULT_AUTORIDADES_ENTRIES[32].name === 'GIOVANNI MORETTO'
  );
  check(
    'aut_062 ainda traz Vinícius na Ba Ap Log (o seed corrige)',
    DEFAULT_AUTORIDADES_ENTRIES[61].name === 'VINÍCIUS GONÇALVES SOUZA' &&
      DEFAULT_AUTORIDADES_ENTRIES[61].role === 'Comandante da Base de Apoio Logístico'
  );
  check(
    'aut_070 ainda traz Bordeaux como "Nomeado" (o seed corrige)',
    DEFAULT_AUTORIDADES_ENTRIES[69].name === 'RODRIGO BORDEAUX MATTOS' &&
      DEFAULT_AUTORIDADES_ENTRIES[69].role === 'Nomeado Comandante da Base de Apoio Logístico do Exército'
  );

  const rec = toRecordFromDefault(DEFAULT_AUTORIDADES_ENTRIES[0]);
  check(
    'default mapeado: persisted false, origem defaults, order preservada',
    rec.persisted === false && rec.origem === 'defaults' && rec.order === 1 &&
      rec.sectionScope === 'siscom'
  );
}

// ---------------------------------------------------------------------------
// Ordenação (igual à da tela)
// ---------------------------------------------------------------------------
console.log('ordenação:');
{
  const list = [
    baseRecord({ id: 'a', name: 'ZULU', category: 'Generais de Brigada', order: 70 }),
    baseRecord({ id: 'b', name: 'ALFA', category: 'Generais de Exército', order: 3 }),
    baseRecord({ id: 'c', name: 'BRAVO', category: 'Generais de Brigada', order: 62 }),
    baseRecord({ id: 'd', name: 'MIKE', category: 'Coronéis', order: null, antiguidadePendente: true }),
    baseRecord({ id: 'e', name: 'NOVO', category: 'Coronéis', order: 97 }),
  ].sort(compareAutoridadesForDisplay);
  check(
    'ordem: categoria, depois order (null por último), depois nome',
    list.map((r) => r.id).join(',') === 'b,c,a,e,d'
  );

  const hierarchyList = [
    baseRecord({ id: 'civ', name: 'CIVIL', category: 'Autoridades Civis, Judiciário e Segurança Pública', order: 80 }),
    baseRecord({ id: 'cap', name: 'CAPITAO', category: 'Capitães', order: 99 }),
    baseRecord({ id: 'gen', name: 'GENERAL', category: 'Generais de Brigada Veteranos', order: 75 }),
    baseRecord({ id: 'maj', name: 'MAJOR', category: 'Majores', order: 98 }),
    baseRecord({ id: 'tc', name: 'TEN CEL', category: 'Tenentes-Coronéis', order: 97 }),
    baseRecord({ id: 'cel', name: 'CORONEL', category: 'Coronéis', order: 96 }),
    baseRecord({ id: 'ten', name: 'TENENTE', category: 'Primeiros-Tenentes', order: 100 }),
  ].sort(compareAutoridadesForDisplay);
  check(
    'ordem hierárquica: Gen Bda Vet → Coronéis → Tenentes-Coronéis → Majores → Capitães → Primeiros-Tenentes → Civis',
    hierarchyList.map((r) => r.id).join(',') === 'gen,cel,tc,maj,cap,ten,civ'
  );

  const defaultsSorted = DEFAULT_AUTORIDADES_ENTRIES.map(toRecordFromDefault).sort(
    compareAutoridadesForDisplay
  );
  check(
    '96 padrões mantêm ordem e ids 100% inalterados',
    defaultsSorted.every((rec, idx) => rec.id === DEFAULT_AUTORIDADES_ENTRIES[idx].id)
  );
}

// ---------------------------------------------------------------------------
// Espelho de om_commanders
// ---------------------------------------------------------------------------
console.log('espelho (mergeOmCommandersIntoAutoridades):');
{
  const mirror = toMirroredAutoridadeRecord(baseCommander());
  check('espelho Gen Bda criado', mirror !== null);
  if (mirror) {
    check('espelho: id "om:<id>"', mirror.id === 'om:cmd_teste_1');
    check('espelho: seção do posto (Generais de Brigada)', mirror.category === 'Generais de Brigada');
    check(
      'espelho: função "Comandante da <OM>"',
      mirror.role === 'Comandante da Brigada de Infantaria Paraquedista'
    );
    check('espelho: origem om_commanders', mirror.origem === 'om_commanders');
    check('espelho: order null (antiguidade não inventada)', mirror.order === null);
    check('espelho: antiguidadePendente true', mirror.antiguidadePendente === true);
    check('espelho: omCommanderId preservado', mirror.omCommanderId === 'cmd_teste_1');
    check('espelho: persisted false', mirror.persisted === false);
    check('espelho: sectionScope siscom', mirror.sectionScope === 'siscom');
  }

  const celMirror = toMirroredAutoridadeRecord(
    baseCommander({
      id: 'cmd_teste_2',
      fullName: 'Alberto Danúbio Manfra Júnior',
      rank: 'Cel',
      omName: '25º Batalhão de Infantaria Paraquedista',
    })
  );
  check('espelho Cel criado', celMirror !== null);
  if (celMirror) {
    check("espelho Cel: seção 'Coronéis'", celMirror.category === 'Coronéis');
    check(
      'espelho Cel: função "Comandante do 25º Batalhão..."',
      celMirror.role === 'Comandante do 25º Batalhão de Infantaria Paraquedista'
    );
  }

  const tcMirror = toMirroredAutoridadeRecord(
    baseCommander({ id: 'cmd_teste_3', fullName: 'Fulano de Tal', rank: 'TC', omName: '26º BI Pqdt' })
  );
  check(
    "espelho TC: seção 'Tenentes-Coronéis'",
    tcMirror !== null && tcMirror.category === 'Tenentes-Coronéis'
  );

  const majMirror = toMirroredAutoridadeRecord(
    baseCommander({ id: 'cmd_teste_4', fullName: 'Beltrano da Silva', rank: 'Major', omName: '1ª Cia Com' })
  );
  check(
    "espelho Major: seção 'Majores'",
    majMirror !== null && majMirror.category === 'Majores'
  );

  check(
    'posto desconhecido → sem espelho (null)',
    toMirroredAutoridadeRecord(baseCommander({ rank: 'Assessor Especial' })) === null
  );

  const merged = mergeOmCommandersIntoAutoridades(
    [baseRecord({ name: 'GIOVANI MORETTO', role: 'Comandante da 1ª Região Militar' })],
    [
      baseCommander({
        id: 'cmd_moretto',
        fullName: 'Giovani Moretto',
        rank: 'Gen Div',
        omName: '1ª Região Militar',
      }),
      baseCommander(),
    ]
  );
  check(
    'comandante já representado pelo nome NÃO gera espelho',
    merged.filter((r) => normalizeCompareKey(r.name) === 'giovani moretto').length === 1
  );
  check(
    'comandante não representado gera espelho',
    merged.some((r) => r.id === 'om:cmd_teste_1')
  );
  check(
    'nenhum espelho usa categoria comandantes-om',
    !merged.some((r) => r.category === 'Comandantes de OM')
  );
}

// ---------------------------------------------------------------------------
// Compare (comparação — roda no lado do Muse, sem endpoint de preview)
// ---------------------------------------------------------------------------
console.log('compareAutoridades:');
{
  const existing = [baseRecord()];

  const fresh = compareAutoridades(existing, [
    baseInput({ name: 'FULANO NOVO', role: 'Cargo Novo Inexistente' }),
  ]);
  check('candidato novo → new', fresh.items[0].action === 'new' && fresh.summary.new === 1);
  check('novo traz suggestedOrder = maxOrder + 1', fresh.items[0].suggestedOrder === 63);

  const unchanged = compareAutoridades(existing, [
    baseInput({
      name: 'VINÍCIUS GONÇALVES SOUZA',
      source: 'Nominata de Autoridades do SISCOM, gerada em 07/12/2026',
      confidence: 'media',
    }),
  ]);
  check('registro idêntico → unchanged', unchanged.items[0].action === 'unchanged');

  const updated = compareAutoridades(existing, [baseInput()]);
  check('titular trocou no cargo → update', updated.items[0].action === 'update');
  check(
    'update lista name nos campos alterados',
    updated.items[0].changedFields?.includes('name') === true
  );

  const dup = compareAutoridades(existing, [
    baseInput({
      name: 'VINÍCIUS GONÇALVES SOUZA',
      role: 'Diretor de Fiscalização de Produtos Controlados',
    }),
  ]);
  check('mesmo nome em outro cargo → duplicate', dup.items[0].action === 'duplicate');

  const batch = compareAutoridades([], [
    baseInput(),
    baseInput({ name: 'OUTRO NOME' }),
  ]);
  check(
    'mesmo cargo repetido no lote → segundo é duplicate',
    batch.items[0].action === 'new' && batch.items[1].action === 'duplicate'
  );

  // Candidato igual ao espelho pelo nome → 'new' (criar o registro
  // próprio), não update nem duplicate.
  const mirror = toMirroredAutoridadeRecord(baseCommander());
  if (mirror) {
    const vsMirror = compareAutoridades([mirror], [
      baseInput({
        name: 'Pedro Aires Pereira Junior',
        rank: 'Gen Bda',
        role: 'Comandante da Bda Inf Pqdt',
        category: 'Generais de Brigada',
        source: 'Comandantes OM (om_commanders)',
        confidence: 'alta',
      }),
    ]);
    check(
      'candidato igual ao espelho pelo nome → new (criar registro próprio)',
      vsMirror.items[0].action === 'new'
    );

    // Nome diferente no mesmo cargo de OM → duplicate (troca de titular
    // vai pela API de Comandantes).
    const vsMirrorOther = compareAutoridades([mirror], [
      baseInput({
        name: 'OUTRO GENERAL QUALQUER',
        rank: 'Gen Bda',
        role: 'Comandante da Brigada de Infantaria Paraquedista',
        category: 'Generais de Brigada',
        source: 'DOU',
        confidence: 'alta',
      }),
    ]);
    check(
      'outro nome no cargo do espelho → duplicate',
      vsMirrorOther.items[0].action === 'duplicate'
    );
  } else {
    check('espelho do compare existe', false);
  }

  // Candidato contra default (Firestore não inicializado): corrige o nome.
  const nigriDefault = toRecordFromDefault(DEFAULT_AUTORIDADES_ENTRIES[5]);
  const nigriFix = compareAutoridades([nigriDefault], [
    baseInput({
      name: 'RICARDO JOSÉ NIGRI',
      rank: 'General de Exército',
      role: 'Chefe do Departamento de Educação e Cultura do Exército',
      category: 'Generais de Exército',
      source: 'DOU, Decreto de 31/03/2026',
      confidence: 'alta',
    }),
  ]);
  check(
    'correção de nome no default → update (não duplicate)',
    nigriFix.items[0].action === 'update' &&
      nigriFix.items[0].existingId === 'aut_006'
  );
}

// ---------------------------------------------------------------------------
// Seed (delta contra os defaults)
// ---------------------------------------------------------------------------
console.log('seed:');
{
  const here = dirname(fileURLToPath(import.meta.url));
  const seed = JSON.parse(readFileSync(join(here, 'autoridades-seed.json'), 'utf8')) as {
    items: Array<{ candidate: unknown; action: string; existingId?: string }>;
  };
  check('seed tem 6 itens (4 correções + 2 novos)', seed.items.length === 6);

  const updates = seed.items.filter((i) => i.action === 'update');
  const news = seed.items.filter((i) => i.action === 'new');
  check('seed: 4 updates e 2 news', updates.length === 4 && news.length === 2);

  let allValid = true;
  for (const item of seed.items) {
    if (!validateAutoridadeInput(item.candidate).ok) allValid = false;
  }
  check('todos os candidatos do seed são válidos', allValid);

  const defaultIds = new Set(DEFAULT_AUTORIDADES_ENTRIES.map((e) => e.id));
  check(
    'updates do seed apontam para ids dos padrões',
    updates.every((i) => i.existingId !== undefined && defaultIds.has(i.existingId))
  );
  check(
    'news do seed não têm existingId',
    news.every((i) => i.existingId === undefined)
  );
  check(
    'seed corrige aut_006, aut_033, aut_062 e aut_070',
    ['aut_006', 'aut_033', 'aut_062', 'aut_070'].every((id) =>
      updates.some((i) => i.existingId === id)
    )
  );
  check(
    'seed não usa categoria comandantes-om',
    !JSON.stringify(seed).includes('comandantes-om')
  );
}

// ---------------------------------------------------------------------------
// Auth (mesma chave da API de Comandantes)
// ---------------------------------------------------------------------------
console.log('auth:');
{
  const saved = process.env.SISCOM_API_KEY;
  delete process.env.SISCOM_API_KEY;
  const noEnv = verifyCommanderApiKey('qualquer-chave-de-teste-123');
  check('sem env → 503', !noEnv.ok && noEnv.status === 503);

  process.env.SISCOM_API_KEY = 'chave-de-teste-com-16-ou-mais';
  const okKey = verifyCommanderApiKey('chave-de-teste-com-16-ou-mais');
  check('chave certa → ok', okKey.ok === true);
  const wrongKey = verifyCommanderApiKey('chave-errada-de-teste-123');
  check('chave errada → 401', !wrongKey.ok && wrongKey.status === 401);
  const missingKey = verifyCommanderApiKey(undefined);
  check('chave ausente → 401', !missingKey.ok && missingKey.status === 401);

  process.env.SISCOM_API_KEY = 'curta';
  const shortKey = verifyCommanderApiKey('curta');
  check('chave configurada curta demais → 503', !shortKey.ok && shortKey.status === 503);

  if (saved === undefined) delete process.env.SISCOM_API_KEY;
  else process.env.SISCOM_API_KEY = saved;
}

// ---------------------------------------------------------------------------
// Rate limit
// ---------------------------------------------------------------------------
console.log('rate limit:');
{
  const ip = `teste-autoridades-${Date.now()}`;
  let allowed = 0;
  for (let i = 0; i < 60; i++) {
    if (checkCommanderApiRateLimit(ip).ok) allowed++;
  }
  check('60 requisições dentro do limite passam', allowed === 60);
  const blocked = checkCommanderApiRateLimit(ip);
  check('61ª requisição no mesmo minuto → 429', !blocked.ok && blocked.status === 429);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
