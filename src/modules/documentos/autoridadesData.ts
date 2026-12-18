export const AUTORIDADES_DOC_ID = 'doc-autoridades-oficial';

export const AUTORIDADES_LIMITS = {
  TITLE_MAX: 140,
  SUBTITLE_MAX: 180,
  CATEGORY_MAX: 120,
  RANK_MAX: 100,
  NAME_MAX: 160,
  ROLE_MAX: 320,
  MIN_ORDER: 1,
  MAX_ORDER: 5000,
} as const;

export const DEFAULT_AUTORIDADES_CATEGORIES = [
  'Generais de Exército',
  'Generais de Exército Veteranos',
  'Generais de Divisão',
  'Generais de Divisão Veteranos',
  'Generais de Brigada',
  'Generais de Brigada Veteranos',
  'Autoridades Civis, Judiciário e Segurança Pública',
] as const;

export interface AutoridadeConfig {
  id: 'main';
  title: string;
  subtitle: string;
  initialized: boolean;
  sectionScope: 'siscom';
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: unknown;
}

export interface AutoridadeEntry {
  id: string;
  category: string;
  rank: string;
  name: string;
  role: string;
  order: number;
  sectionScope: 'siscom';
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: unknown;
}

export const DEFAULT_AUTORIDADES_CONFIG: Omit<
  AutoridadeConfig,
  'updatedByUid' | 'updatedByName' | 'updatedAt'
> = {
  id: 'main',
  title: 'NOMINATA DE AUTORIDADES',
  subtitle: 'Autoridades Militares, Civis, Judiciário e Segurança Pública — Referência 2026',
  initialized: false,
  sectionScope: 'siscom',
};

type RawAuthorityTuple = readonly [
  category: string,
  rank: string,
  name: string,
  role: string,
];

const RAW_AUTORIDADES_LIST: readonly RawAuthorityTuple[] = [
  // ==================== Generais de Exército (1–8) ====================
  [
    'Generais de Exército',
    'Almirante de Esquadra',
    'EDUARDO MACHADO VASQUEZ',
    'Comandante de Operações Navais',
  ],
  [
    'Generais de Exército',
    'Almirante de Esquadra',
    'EDGAR LUIZ SIQUEIRA BARBOSA',
    'Diretor-Geral do Material da Marinha',
  ],
  [
    'Generais de Exército',
    'Almirante de Esquadra (FN)',
    'CARLOS CHAGAS VIANNA BRAGA',
    'Comandante-Geral do Corpo de Fuzileiros Navais',
  ],
  [
    'Generais de Exército',
    'General de Exército',
    'KLEBER NUNES DE VASCONCELLOS',
    'Comandante de Operações Terrestres',
  ],
  [
    'Generais de Exército',
    'General de Exército',
    'PEDRO CELSO COELHO MONTENEGRO',
    'Comandante Militar do Leste',
  ],
  [
    'Generais de Exército',
    'General de Exército',
    'JOSÉ RICARDO NIGRI',
    'Chefe do Departamento de Educação e Cultura do Exército',
  ],
  [
    'Generais de Exército',
    'General de Exército',
    'FLÁVIO ALVARENGA FILHO',
    'Nomeado Comandante Militar do Nordeste',
  ],
  [
    'Generais de Exército',
    'Tenente Brigadeiro do Ar',
    'SÉRGIO RODRIGUES PEREIRA BASTOS JUNIOR',
    'Diretor-Geral do Departamento de Controle do Espaço Aéreo',
  ],

  // ==================== Generais de Exército Veteranos (9–24) ====================
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'ENZO MARTINS PERI',
    'Antigo e Eterno Comandante do Exército',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'JÚLIO CÉSAR ARRUDA',
    'Antigo e Eterno Comandante do Exército',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'JOSÉ CARLOS LEITE FILHO',
    'Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'LUIZ GONZAGA SCHROEDER LESSA',
    'Antigo e Eterno Comandante Militar do Leste',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'LUIZ SELDON DA SILVA MUNIZ',
    'Antigo e Eterno Comandante Militar do Leste',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'GILBERTO BARBOSA DE FIGUEIREDO',
    'Antigo Chefe do Departamento de Educação e Cultura do Exército',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'DOMINGOS CARLOS DE CAMPOS CURADO',
    'Antigo e Eterno Comandante Militar do Leste',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'RENATO CESAR TIBAU DA COSTA',
    'Antigo e Eterno Chefe do Estado-Maior do Exército',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'IVAN DE MENDONÇA BASTOS',
    'Antigo e Eterno Chefe do Departamento de Ensino e Pesquisa',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'RAYMUNDO NONATO DE CERQUEIRA FILHO',
    'Antigo Ministro do STM e Antigo e Eterno Chefe do Estado-Maior da 1ª Divisão de Exército',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'RUI ALVES CATÃO',
    'Antigo e Eterno Comandante Militar do Leste',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'RUI MONARCA DA SILVEIRA',
    'Antigo e Eterno Chefe do Departamento de Ensino e Pesquisa e Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'OSWALDO DE JESUS FERREIRA',
    'Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'LUIS EDUARDO RAMOS BAPTISTA PEREIRA',
    'Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'LAERTE DE SOUZA SANTOS',
    'Antigo Chefe do Estado-Maior Conjunto das Forças Armadas',
  ],
  [
    'Generais de Exército Veteranos',
    'General de Exército Veterano',
    'ANDRÉ LUIS NOVAES MIRANDA',
    'Antigo e Eterno Comandante Militar do Leste',
  ],

  // ==================== Generais de Divisão (25–38) ====================
  [
    'Generais de Divisão',
    'Vice Almirante',
    'GUSTAVO CALERO GARRIGA PIRES',
    'Comandante do 1º Distrito Naval',
  ],
  [
    'Generais de Divisão',
    'Vice Almirante (FN)',
    'PEDRO LUIZ GUEIROZ TAULOIS',
    'Comandante da Força de Fuzileiros da Esquadra',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'ALEXANDRE OLIVEIRA CANTANHEDE LAGO',
    'Comandante da Escola Superior de Guerra',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'ARMANDO MORADO FERREIRA',
    'Chefe de Ensino, Pesquisa, Desenvolvimento e Inovação do Departamento de Ciência e Tecnologia',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'EDUARDO TAVARES MARTINS',
    'Vice-Chefe do Estado-Maior do Exército',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'ADRIANO FRUCTUOSO DA COSTA',
    'Comandante da 4ª Região Militar',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'JURACI FERREIRA GALDINO',
    'Comandante do Instituto Militar de Engenharia',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'JOÃO FELIPE DIAS ALVES',
    'Comandante Militar do Planalto',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'GIOVANNI MORETTO',
    'Comandante da 1ª Região Militar',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'FERNANDO BARTHOLOMEU FERNANDES',
    'Vice-Chefe do Departamento de Educação e Cultura do Exército',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'ANTÔNIO BISPO DE OLIVEIRA FILHO',
    'Diretor de Educação Técnica Militar',
  ],
  [
    'Generais de Divisão',
    'General de Divisão',
    'EDUARDO DA VEIGA CABRAL',
    'Diretor de Educação Superior Militar',
  ],
  [
    'Generais de Divisão',
    'Major Brigadeiro do Ar',
    'HELMER BARBOSA GILBERTO',
    'Comandante da Universidade da Força Aérea',
  ],
  [
    'Generais de Divisão',
    'Major Brigadeiro do Ar',
    'MAX CINTRA MOREIRA',
    'Comandante do Terceiro Comando Aéreo Regional',
  ],

  // ==================== Generais de Divisão Veteranos (39–50) ====================
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'LEONE DA SILVEIRA LEE',
    'Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'GILBERTO RODRIGUES PIMENTEL',
    'Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'PAULO ROBERTO LARANJEIRA CALDAS',
    'Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'PEDRO PAULO DE MELLO BRAGA',
    'Chefe do Escritório de Gestão da Assessoria de Governança e Gestão do Departamento de Educação e Cultura do Exército',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'MAURO SINOTT LOPES',
    'Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'ANTONIO MANOEL DE BARROS',
    'Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'WILLIAM GEORGES FELIPPE ABRAHÃO',
    'Diretor do Departamento de Projetos Sociais do Ministério da Defesa e Antigo e Eterno Comandante da 1ª Divisão de Exército',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'GUSTAVO HENRIQUE DUTRA DE MENEZES',
    'Antigo e Eterno Chefe do Estado-Maior da 1ª Divisão de Exército',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'DÉCIO DOS SANTOS BRASIL',
    'Assessor de Governança e Gestão do Departamento de Educação e Cultura do Exército',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'RIYUZO IKEDA',
    'Chefe da Assessoria de Governança e Gestão do DECEx',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'EXPEDITO ALVES DE LIMA',
    'Vice-Presidente da Fundação Cultural Exército Brasileiro',
  ],
  [
    'Generais de Divisão Veteranos',
    'General de Divisão Veterano',
    'WILLIAMS JOSÉ SOARES',
    'Gerente do Projeto Estruturante Sistema Militar Operacional Terrestre',
  ],

  // ==================== Generais de Brigada (51–71) ====================
  [
    'Generais de Brigada',
    'Contra-Almirante',
    'ALEXANDRE VASCONCELLOS TONINI',
    'Comandante da Força Aeronaval',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'JASON SILVA DIAMANTINO',
    'Aluno do Curso de Altos Estudos de Política e Estratégia',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'TALMO EVARISTO DO NASCIMENTO',
    'Diretoria de Educação Preparatória e Assistencial',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'RICHARD WALLACE SCOTT MURRAY',
    'Chefe do Centro de Capacitação Física do Exército',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'FRANCISCO DE ASSIS COSTA ALMEIDA JÚNIOR',
    'Diretor do Patrimônio Histórico e Cultural do Exército',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'RONALD ALEXANDRE MANDIM DE OLIVEIRA',
    'Comandante da Escola de Sargentos das Armas',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'IGOR LESSA PASINATO',
    'Comandante da Academia Militar das Agulhas Negras',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'LUCIO ALVES DE SOUZA',
    'Chefe do Preparo da Força Terrestre',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'JOÃO PAULO ZAGO',
    'Chefe do Centro de Avaliações do Exército',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'CARLOS ALBERTO MOUTINHO VAZ',
    'Comandante da Escola de Comando e Estado-Maior do Exército',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'MARCELO MARTINI MONTEIRO',
    'Comandante da Escola de Aperfeiçoamento de Oficiais',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'VINÍCIUS GONÇALVES SOUZA',
    'Comandante da Base de Apoio Logístico',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'EMERSON AFONSO AZEVEDO COSTA',
    'Chefe do Estado-Maior do Comando Militar do Leste',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'CARLOS EDUARDO PEREIRA PORTO ALEGRE ROSA',
    'Comandante da Artilharia Divisionária da 1ª Divisão de Exército',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'MARCELO DE MELO PONTES FELICIANO',
    'Comandante da Brigada de Infantaria de Montanha e Chefe do Centro de Coordenação de Operações do Comando Militar do Leste',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'RUY TERRA FILHO',
    'Diretor do Hospital Central do Exército',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'MAURÍCIO RAMOS DE RESENDE NEVES',
    'Chefe do Centro Tecnológico do Exército',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'CARLOS ALEXANDRE BASTOS DE VASCONCELLOS',
    'Diretor de Fabricação',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'SERGIO RICARDO REIS MATOS',
    'Comandante do Grupamento de Unidades Escola - 9ª Brigada de Infantaria Motorizada',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'RODRIGO BORDEAUX MATTOS',
    'Nomeado Comandante da Base de Apoio Logístico do Exército',
  ],
  [
    'Generais de Brigada',
    'General de Brigada',
    'PAULO ANTÔNIO RIBEIRO SILVA JUNIOR',
    'Chefe do Estado-Maior da Brigada de Infantaria Pára-quedista',
  ],

  // ==================== Generais de Brigada Veteranos (72–79) ====================
  [
    'Generais de Brigada Veteranos',
    'General de Brigada Veterano',
    'ERNESTO DE LIMA GIL',
    'Chefe da Assessoria de Relações Institucionais do Comando Militar do Leste',
  ],
  [
    'Generais de Brigada Veteranos',
    'General de Brigada Veterano',
    'NILTON JOSÉ BATISTA MORENO JÚNIOR',
    'Assessor do Comando Militar do Leste',
  ],
  [
    'Generais de Brigada Veteranos',
    'General de Brigada Veterano',
    'LOURENÇO WILLIAM DA SILVA RIBEIRO PINHO',
    'Assessor Especial de Doutrina do Departamento de Educação e Cultura do Exército',
  ],
  [
    'Generais de Brigada Veteranos',
    'General de Brigada Veterano',
    'SEVERINO DE RAMOS BENTO DA PAIXÃO',
    'Assessor Especial do DECEx',
  ],
  [
    'Generais de Brigada Veteranos',
    'General de Brigada Veterano',
    'WALTER NILTON PINA STOFFEL',
    'Assessor Especial do DECEx',
  ],
  [
    'Generais de Brigada Veteranos',
    'General de Brigada Veterano',
    'MARCIO BESSA CAMPOS',
    'Gerente do Projeto de Implantação do Colégio Militar da Vila Militar',
  ],
  [
    'Generais de Brigada Veteranos',
    'General de Brigada Veterano',
    'ÉRICO EDUARDO ÁLVARES ARAGÃO',
    'Assessor Técnico de Projetos Decex - DESMIL',
  ],
  [
    'Generais de Brigada Veteranos',
    'General de Brigada Veterano',
    'RONALDO BARCELLOS FERREIRA DE ARAUJO',
    'Assessor de Patrimônio do Cmdo da 1ª RM',
  ],

  // ==================== Autoridades Civis, Judiciário e Segurança Pública (80–96) ====================
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Desembargador',
    'ANDRÉ RICARDO DE FRANCISCIS RAMOS',
    'Tribunal de Justiça do Rio de Janeiro',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Juiz Federal',
    'JOCLEBER ROCHA VASCONCELOS',
    'Juiz Federal da 4ª Auditoria da 1ª Circunscrição Jurídica Militar',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Juiz Federal',
    'ALEXANDRE DA SILVA ARRUDA',
    'Juiz Federal do Tribunal Regional Federal da 2ª Região',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Procurador',
    'JORGE AUGUSTO LIMA MELGAÇO',
    'Procurador da Justiça Militar da União',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Promotor',
    'MÁRIO ANDRÉ DA SILVA PORTO',
    'Promotor do Ministério Público Militar',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Promotor',
    'FERNANDO HUGO MIRANDA TELES',
    'Promotor do Ministério Público Militar',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Promotor',
    'MILORD JOSE GUIMARÃES SILVA',
    'Promotor do Ministério Público Militar',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Coronel PM',
    'ARISTHEU DE GÓES LOPES',
    'Comandante de Operações Especiais da Polícia Militar do Rio de Janeiro',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Coronel Veterano',
    'LUIZ SERGIO MELUCCI SALGUEIRO',
    'Presidente da Fundação Osório',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Coronel Veterano',
    'WALTER HENRIQUE AMARAL DE DEUS',
    'Representante GBOEX - Rio de Janeiro',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Coronel Veterano',
    'JOSE CHARBEL ALMAIR DE NADER BITENCOURT',
    'Gerente do Escritório da POUPEX - Seção Vila Militar',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    '1º Tenente PM',
    'NEILTON BARBALHO DE MORAIS',
    'Oficial de operações do 1º Batalhão de Polícia Militar',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Subtenente PM',
    'MÁRCIO LEANDRO CONCEIÇÃO MORATÓRIO',
    'Comandante do Grupo de Ações Táticas do 1º Batalhão de Polícia Militar',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Delegado de Polícia',
    'REGINALDO FELIX VALL LLOVERAS',
    'Delegado de Polícia Titular da 30ª Delegacia de Polícia (Marechal Hermes)',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Delegado de Polícia',
    'ALESANDRO PETRALANDA SANTOS',
    'Delegado de Polícia Titular da 33ª Delegacia de Polícia (Realengo)',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    'Delegado de Polícia',
    'FABRÍCIO OLIVEIRA PEREIRA',
    'Delegado Coordenador da Coordenadoria de Recursos Especiais',
  ],
  [
    'Autoridades Civis, Judiciário e Segurança Pública',
    '1º Tenente R/2 Veterano',
    'FERNANDO ANTÔNIO DE FIGUEIREDO SIMÕES',
    'Presidente da Associação dos Oficiais da Reserva do Exército',
  ],
];

export const DEFAULT_AUTORIDADES_ENTRIES: readonly AutoridadeEntry[] = RAW_AUTORIDADES_LIST.map(
  ([category, rank, name, role], idx) => ({
    id: `aut_${String(idx + 1).padStart(3, '0')}`,
    category,
    rank,
    name,
    role,
    order: idx + 1,
    sectionScope: 'siscom' as const,
  })
);

export const HIERARCHICAL_AUTORIDADES_CATEGORIES = [
  'Generais de Exército',
  'Generais de Exército Veteranos',
  'Generais de Divisão',
  'Generais de Divisão Veteranos',
  'Generais de Brigada',
  'Generais de Brigada Veteranos',
  'Coronéis',
  'Coronéis Veteranos',
  'Tenentes-Coronéis',
  'Tenentes-Coronéis Veteranos',
  'Majores',
  'Majores Veteranos',
  'Capitães',
  'Capitães Veteranos',
  'Primeiros-Tenentes',
  'Primeiros-Tenentes Veteranos',
  'Segundos-Tenentes',
  'Segundos-Tenentes Veteranos',
  'Aspirantes a Oficial',
  'Subtenentes',
  'Subtenentes Veteranos',
  'Primeiros-Sargentos',
  'Primeiros-Sargentos Veteranos',
  'Segundos-Sargentos',
  'Segundos-Sargentos Veteranos',
  'Terceiros-Sargentos',
  'Terceiros-Sargentos Veteranos',
  'Cabos',
  'Soldados',
  'Autoridades Civis, Judiciário e Segurança Pública',
] as const;

export type HierarchicalAutoridadeCategory =
  (typeof HIERARCHICAL_AUTORIDADES_CATEGORIES)[number];

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeRankOrCategoryKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const BLOCKED_CATEGORY_KEYS = new Set<string>([
  'comandantes om',
  'comandantes de om',
  'comandante om',
  'comandante de om',
  'generais',
  'general',
]);

const CATEGORY_ALIAS_MAP: Readonly<Record<string, HierarchicalAutoridadeCategory>> = {
  'generais de exercito': 'Generais de Exército',
  'generais exercito': 'Generais de Exército',
  'generais de exercito veteranos': 'Generais de Exército Veteranos',
  'generais exercito veteranos': 'Generais de Exército Veteranos',
  'generais de divisao': 'Generais de Divisão',
  'generais divisao': 'Generais de Divisão',
  'generais de divisao veteranos': 'Generais de Divisão Veteranos',
  'generais divisao veteranos': 'Generais de Divisão Veteranos',
  'generais de brigada': 'Generais de Brigada',
  'generais brigada': 'Generais de Brigada',
  'generais de brigada veteranos': 'Generais de Brigada Veteranos',
  'generais brigada veteranos': 'Generais de Brigada Veteranos',
  coroneis: 'Coronéis',
  'coroneis veteranos': 'Coronéis Veteranos',
  'tenentes coroneis': 'Tenentes-Coronéis',
  'tenente coroneis': 'Tenentes-Coronéis',
  'tenentes coroneis veteranos': 'Tenentes-Coronéis Veteranos',
  'tenente coroneis veteranos': 'Tenentes-Coronéis Veteranos',
  majores: 'Majores',
  'majores veteranos': 'Majores Veteranos',
  capitaes: 'Capitães',
  'capitaes veteranos': 'Capitães Veteranos',
  'primeiros tenentes': 'Primeiros-Tenentes',
  '1 tenentes': 'Primeiros-Tenentes',
  '1o tenentes': 'Primeiros-Tenentes',
  '1a tenentes': 'Primeiros-Tenentes',
  'primeiros tenentes veteranos': 'Primeiros-Tenentes Veteranos',
  '1 tenentes veteranos': 'Primeiros-Tenentes Veteranos',
  '1o tenentes veteranos': 'Primeiros-Tenentes Veteranos',
  'segundos tenentes': 'Segundos-Tenentes',
  '2 tenentes': 'Segundos-Tenentes',
  '2o tenentes': 'Segundos-Tenentes',
  '2a tenentes': 'Segundos-Tenentes',
  'segundos tenentes veteranos': 'Segundos-Tenentes Veteranos',
  '2 tenentes veteranos': 'Segundos-Tenentes Veteranos',
  '2o tenentes veteranos': 'Segundos-Tenentes Veteranos',
  'aspirantes a oficial': 'Aspirantes a Oficial',
  'aspirantes oficial': 'Aspirantes a Oficial',
  aspirantes: 'Aspirantes a Oficial',
  subtenentes: 'Subtenentes',
  suboficiais: 'Subtenentes',
  'subtenentes veteranos': 'Subtenentes Veteranos',
  'suboficiais veteranos': 'Subtenentes Veteranos',
  'primeiros sargentos': 'Primeiros-Sargentos',
  '1 sargentos': 'Primeiros-Sargentos',
  '1o sargentos': 'Primeiros-Sargentos',
  '1a sargentos': 'Primeiros-Sargentos',
  'primeiros sargentos veteranos': 'Primeiros-Sargentos Veteranos',
  '1 sargentos veteranos': 'Primeiros-Sargentos Veteranos',
  '1o sargentos veteranos': 'Primeiros-Sargentos Veteranos',
  'segundos sargentos': 'Segundos-Sargentos',
  '2 sargentos': 'Segundos-Sargentos',
  '2o sargentos': 'Segundos-Sargentos',
  '2a sargentos': 'Segundos-Sargentos',
  'segundos sargentos veteranos': 'Segundos-Sargentos Veteranos',
  '2 sargentos veteranos': 'Segundos-Sargentos Veteranos',
  '2o sargentos veteranos': 'Segundos-Sargentos Veteranos',
  'terceiros sargentos': 'Terceiros-Sargentos',
  '3 sargentos': 'Terceiros-Sargentos',
  '3o sargentos': 'Terceiros-Sargentos',
  '3a sargentos': 'Terceiros-Sargentos',
  'terceiros sargentos veteranos': 'Terceiros-Sargentos Veteranos',
  '3 sargentos veteranos': 'Terceiros-Sargentos Veteranos',
  '3o sargentos veteranos': 'Terceiros-Sargentos Veteranos',
  cabos: 'Cabos',
  soldados: 'Soldados',
  'autoridades civis judiciario e seguranca publica':
    'Autoridades Civis, Judiciário e Segurança Pública',
  'civis judiciario seguranca': 'Autoridades Civis, Judiciário e Segurança Pública',
  'autoridades civis': 'Autoridades Civis, Judiciário e Segurança Pública',
};

const SECURITY_FORCE_RANK_RE =
  /\b(pm|pm[a-z]{2}|bm|cbm[a-z]{0,2}|bombeiro militar|policia militar)\b/;

const VETERAN_RANK_RE = /\b(veteran[oa]s?|r\s*1|r1|rm1|reserva|reformad[oa])\b/;

/**
 * Infere a seção hierárquica da nominata a partir do posto/graduação informado.
 * Suporta abreviações e formas por extenso do Exército, Marinha e FAB, além de
 * detectar Veteranos/Reserva. Quando `includeSecurityForces` é true (padrão na
 * interface), postos da PM/BM são encaminhados para a seção de Segurança Pública.
 */
export function inferAutoridadeCategoryFromRank(
  rank: string,
  options?: { includeSecurityForces?: boolean }
): HierarchicalAutoridadeCategory | null {
  const k = normalizeRankOrCategoryKey(rank);
  if (!k) return null;

  if (SECURITY_FORCE_RANK_RE.test(k)) {
    return options?.includeSecurityForces
      ? 'Autoridades Civis, Judiciário e Segurança Pública'
      : null;
  }

  const isVet = VETERAN_RANK_RE.test(k);
  const pick = (
    active: HierarchicalAutoridadeCategory,
    vet?: HierarchicalAutoridadeCategory
  ): HierarchicalAutoridadeCategory => (isVet && vet ? vet : active);

  // Oficiais-Generais (mais específicos primeiro para não confundir Major-Brigadeiro / Tenente-Brigadeiro)
  if (/^(gen ex|general de exercito|almirante de esquadra|alm esq|tenente brigadeiro|ten brig)\b/.test(k)) {
    return pick('Generais de Exército', 'Generais de Exército Veteranos');
  }
  if (/^(gen div|general de divisao|vice almirante|v alm|major brigadeiro|maj brig)\b/.test(k)) {
    return pick('Generais de Divisão', 'Generais de Divisão Veteranos');
  }
  if (/^(gen bda|general de brigada|contra almirante|c alm|brigadeiro)\b/.test(k)) {
    return pick('Generais de Brigada', 'Generais de Brigada Veteranos');
  }

  // Oficiais Superiores (Tenente-Coronel antes de Coronel e Tenente; CMG/CF/CC antes de Capitão)
  if (/^(tc|ten cel|tenente coronel|capitao de fragata|cap frag)\b/.test(k)) {
    return pick('Tenentes-Coronéis', 'Tenentes-Coronéis Veteranos');
  }
  if (/^(cel|coronel|capitao de mar e guerra|cap mar e guerra|cmg)\b/.test(k)) {
    return pick('Coronéis', 'Coronéis Veteranos');
  }
  if (/^(maj|major|capitao de corveta|cap corv)\b/.test(k)) {
    return pick('Majores', 'Majores Veteranos');
  }

  // Oficiais Intermediários e Subalternos
  if (/^(cap|capitao|capita|capitao tenente|cap ten)\b/.test(k)) {
    return pick('Capitães', 'Capitães Veteranos');
  }
  if (/^(1 ten|1o ten|1a ten|1 tenente|1o tenente|1a tenente|primeiro tenente|primeira tenente)\b/.test(k)) {
    return pick('Primeiros-Tenentes', 'Primeiros-Tenentes Veteranos');
  }
  if (/^(2 ten|2o ten|2a ten|2 tenente|2o tenente|2a tenente|segundo tenente|segunda tenente)\b/.test(k)) {
    return pick('Segundos-Tenentes', 'Segundos-Tenentes Veteranos');
  }
  if (/^(asp|aspirante|guarda marinha)\b/.test(k)) {
    return 'Aspirantes a Oficial';
  }

  // Praças
  if (/^(st|subten|subtenente|suboficial)\b/.test(k)) {
    return pick('Subtenentes', 'Subtenentes Veteranos');
  }
  if (/^(1 sgt|1o sgt|1a sgt|1 sargento|1o sargento|1a sargento|primeiro sargento|primeira sargento)\b/.test(k)) {
    return pick('Primeiros-Sargentos', 'Primeiros-Sargentos Veteranos');
  }
  if (/^(2 sgt|2o sgt|2a sgt|2 sargento|2o sargento|2a sargento|segundo sargento|segunda sargento)\b/.test(k)) {
    return pick('Segundos-Sargentos', 'Segundos-Sargentos Veteranos');
  }
  if (/^(3 sgt|3o sgt|3a sgt|3 sargento|3o sargento|3a sargento|terceiro sargento|terceira sargento)\b/.test(k)) {
    return pick('Terceiros-Sargentos', 'Terceiros-Sargentos Veteranos');
  }
  if (/^(cb|cabo)\b/.test(k)) {
    return 'Cabos';
  }
  if (/^(sd|soldado|marinheiro)\b/.test(k)) {
    return 'Soldados';
  }

  return null;
}

/**
 * Normaliza um nome de seção (rótulo, slug ou posto no singular) para o rótulo
 * hierárquico canônico quando conhecido; retorna null para seções personalizadas.
 */
export function normalizeKnownAutoridadeCategory(
  value: string
): HierarchicalAutoridadeCategory | null {
  const key = normalizeRankOrCategoryKey(value);
  if (!key || BLOCKED_CATEGORY_KEYS.has(key)) return null;
  if (CATEGORY_ALIAS_MAP[key]) return CATEGORY_ALIAS_MAP[key];
  return inferAutoridadeCategoryFromRank(value, { includeSecurityForces: false });
}

/**
 * Resolve uma categoria informada (ou deriva do posto quando ausente).
 * Aceita todas as seções hierárquicas (rótulo, slug ou posto) e também novas
 * seções válidas dentro do limite de tamanho, rejeitando apenas valores vazios,
 * proibidos ("comandantes-om", "Generais" ambíguo) ou acima do limite.
 */
export function resolveAutoridadeCategory(
  rawCategory: string,
  rank?: string
): string | null {
  const cleanCategory = rawCategory
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanCategory) {
    if (cleanCategory.length > AUTORIDADES_LIMITS.CATEGORY_MAX) return null;
    const key = normalizeRankOrCategoryKey(cleanCategory);
    if (!key || BLOCKED_CATEGORY_KEYS.has(key)) return null;
    const known = normalizeKnownAutoridadeCategory(cleanCategory);
    if (known) return known;
    return cleanCategory;
  }

  if (rank) {
    return inferAutoridadeCategoryFromRank(rank, { includeSecurityForces: true });
  }

  return null;
}

export function getCategorySortIndex(category: string): number {
  const exactIdx = (HIERARCHICAL_AUTORIDADES_CATEGORIES as readonly string[]).indexOf(category);
  if (exactIdx !== -1) return exactIdx;

  const known = normalizeKnownAutoridadeCategory(category);
  if (known) {
    return (HIERARCHICAL_AUTORIDADES_CATEGORIES as readonly string[]).indexOf(known);
  }

  return HIERARCHICAL_AUTORIDADES_CATEGORIES.length + 1;
}
