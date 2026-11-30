import { GoogleGenAI, Type, type Schema } from '@google/genai';

export interface ExtractedCommanderCandidate {
  fullName: string;
  rank: string;
  branch: string;
  birthDay: number;
  birthMonth: number;
  birthYear: number;
  birthDateRaw: string;
  omName: string;
  doubtfulFields: string[];
  notes: string;
}

export interface ExtractCommandersResponse {
  providerUsed: 'gemini';
  modelUsed: string;
  records: ExtractedCommanderCandidate[];
}

export interface PageImagePayload {
  mimeType: string;
  dataBase64: string;
}

export interface ValidatedExtractCommandersBody {
  fileName: string;
  rawText: string;
  pageImages: PageImagePayload[];
}

const EXTRACT_MODEL = 'gemini-4-hydrogen';
const MAX_RAW_TEXT_CHARS = 120_000;
const MAX_PAGE_IMAGES = 12;
const MAX_IMAGE_BASE64_CHARS = 2_400_000;

const COMMANDER_EXTRACT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    records: {
      type: Type.ARRAY,
      description:
        'Lista ordenada de TODOS os comandantes de Organização Militar encontrados explicitamente no documento. Nunca invente ou complete dados inexistentes.',
      items: {
        type: Type.OBJECT,
        properties: {
          fullName: {
            type: Type.STRING,
            description:
              'Nome completo do comandante (sem repetir posto/graduação ou arma/quadro/serviço). Vazio "" se não encontrado.',
          },
          rank: {
            type: Type.STRING,
            description:
              'Posto ou graduação do comandante exatamente como encontrado ou padronizado em abreviação do Exército Brasileiro (ex.: Gen Ex, Gen Div, Gen Bda, Cel, TC, Maj, Cap, 1º Ten, 2º Ten). Vazio "" se não constar no documento.',
          },
          branch: {
            type: Type.STRING,
            description:
              'Arma, quadro ou serviço (ex.: Inf, Cav, Art, Eng, Com, Int, QMB, Sau, QEM, QCO, QAO, Av, etc.). Vazio "" se não constar no documento.',
          },
          birthDay: {
            type: Type.INTEGER,
            description:
              'Dia do nascimento/aniversário (1 a 31). Retorne 0 se não encontrado ou ilegível.',
          },
          birthMonth: {
            type: Type.INTEGER,
            description:
              'Mês do nascimento/aniversário (1 a 12). Retorne 0 se não encontrado ou ilegível.',
          },
          birthYear: {
            type: Type.INTEGER,
            description:
              'Ano de nascimento (4 dígitos, ex.: 1978) somente se constar explicitamente no documento. Retorne 0 se não houver ano de nascimento.',
          },
          birthDateRaw: {
            type: Type.STRING,
            description:
              'Trecho original da data encontrada no documento (ex.: "14/05/1978", "14 MAI", "05 de agosto"). Vazio "" se não encontrada.',
          },
          omName: {
            type: Type.STRING,
            description:
              'Nome da Organização Militar (OM) que comanda (ex.: "1º BI Mec (Es)", "9ª Bda Inf Mtz", "25º BI Pqdt", etc.). Vazio "" se não constar.',
          },
          doubtfulFields: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              'Lista dos campos ausentes, ambíguos ou com leitura incerta entre: "fullName", "rank", "branch", "birthDay", "birthMonth", "birthYear", "omName".',
          },
          notes: {
            type: Type.STRING,
            description:
              'Observação curta apenas quando houver ambiguidade, rasura ou campo duvidoso para conferência humana. Vazio "" se tudo estiver claro.',
          },
        },
        required: [
          'fullName',
          'rank',
          'branch',
          'birthDay',
          'birthMonth',
          'birthYear',
          'birthDateRaw',
          'omName',
          'doubtfulFields',
          'notes',
        ],
      },
    },
  },
  required: ['records'],
};

export function validateExtractCommandersBody(
  body: unknown
):
  | { ok: true; payload: ValidatedExtractCommandersBody }
  | { ok: false; status: number; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Corpo da requisição inválido.' };
  }

  const obj = body as Record<string, unknown>;
  const fileName =
    typeof obj.fileName === 'string' && obj.fileName.trim()
      ? obj.fileName.trim().slice(0, 180)
      : 'relacao_comandantes';

  const rawText = typeof obj.rawText === 'string' ? obj.rawText.trim() : '';
  if (rawText.length > MAX_RAW_TEXT_CHARS) {
    return {
      ok: false,
      status: 400,
      error: `O texto extraído excede o limite de ${MAX_RAW_TEXT_CHARS.toLocaleString('pt-BR')} caracteres.`,
    };
  }

  const pageImages: PageImagePayload[] = [];
  if (Array.isArray(obj.pageImages)) {
    for (const item of obj.pageImages.slice(0, MAX_PAGE_IMAGES)) {
      if (!item || typeof item !== 'object') continue;
      const mimeType =
        typeof (item as { mimeType?: unknown }).mimeType === 'string'
          ? (item as { mimeType: string }).mimeType.trim()
          : '';
      const dataBase64 =
        typeof (item as { dataBase64?: unknown }).dataBase64 === 'string'
          ? (item as { dataBase64: string }).dataBase64.trim()
          : '';
      if (
        /^image\/(?:jpeg|jpg|png|webp)$/i.test(mimeType) &&
        dataBase64.length > 0 &&
        dataBase64.length <= MAX_IMAGE_BASE64_CHARS
      ) {
        pageImages.push({ mimeType, dataBase64 });
      }
    }
  }

  if (!rawText && pageImages.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Nenhum conteúdo legível foi encontrado no arquivo enviado.',
    };
  }

  return {
    ok: true,
    payload: {
      fileName,
      rawText,
      pageImages,
    },
  };
}

const VALID_DOUBT_FIELDS = new Set([
  'fullName',
  'rank',
  'branch',
  'birthDay',
  'birthMonth',
  'birthYear',
  'omName',
]);

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function clampInt(value: unknown, min: number, max: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < min || n > max) return 0;
  return n;
}

export async function extractCommandersWithGemini(
  payload: ValidatedExtractCommandersBody
): Promise<ExtractCommandersResponse> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'Chave da API Gemini não configurada no servidor. Verifique as configurações em Settings > Secrets.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = `Você é um analista especializado em relações militares do Exército Brasileiro (EB).
Sua tarefa é ler documentos (tabelas, listas, PDFs, Word, Excel, CSV, TXT ou imagens escaneadas) contendo relações de Comandantes de Organizações Militares (OM) e extrair TODOS os comandantes encontrados.

REGRAS ABSOLUTAS (SIGA RIGOROSAMENTE):
1. NUNCA INVENTE, DEDUZA OU COMPLETE INFORMAÇÕES QUE NÃO ESTEJAM EXPLICITAMENTE NO DOCUMENTO.
   - Se o documento não informar a Arma/Quadro/Serviço de um comandante, retorne branch: "" e inclua "branch" em doubtfulFields.
   - Se o documento não informar o ano de nascimento (apenas dia e mês, ex.: "15/08" ou "15 AGO"), retorne birthYear: 0 (NÃO invente um ano).
   - Se o dia ou mês estiver ausente ou ilegível, retorne 0 e inclua "birthDay"/"birthMonth" em doubtfulFields.
   - Se a OM não estiver explícita para aquele registro, retorne omName: "" e inclua "omName" em doubtfulFields.
2. EXTRAIA TODOS OS REGISTROS:
   - Não pule linhas nem resuma. Extraia cada comandante presente no documento.
   - Ignore linhas que sejam apenas títulos de tabela, cabeçalhos institucionais, rodapés ou numeração de página.
3. SEPARAÇÃO CORRETA DOS CAMPOS:
   - rank: Posto/Graduação (ex.: "Gen Ex", "Gen Div", "Gen Bda", "Cel", "TC", "Maj", "Cap", "1º Ten", "2º Ten", "ST", "1º Sgt", etc.). Converta "TEN CEL" ou "TEN-CEL" para "TC", "CORONEL" para "Cel", "MAJOR" para "Maj", "CAPITÃO" para "Cap" quando inequívoco.
   - branch: Arma, Quadro ou Serviço (ex.: "Inf", "Cav", "Art", "Eng", "Com", "Int", "QMB", "MB", "Sau", "Med", "Dent", "Farm", "QEM", "QCO", "QAO", "Av"). NÃO misture a arma dentro do nome completo nem dentro do posto.
   - fullName: Nome completo do militar, sem posto/graduação e sem arma/quadro.
   - omName: Organização Militar (OM) que comanda (ex.: "1º BI Mec (Es)", "9ª Bda Inf Mtz", "25º BI Pqdt", "CML", etc.).
   - birthDay / birthMonth / birthYear: converta datas no formato brasileiro DD/MM/AAAA, DD/MM, "15 AGO", "15 de agosto", etc. ATENÇÃO: no Brasil a ordem padrão é DIA/MÊS (DD/MM), nunca inverta dia e mês.
4. SINALIZAÇÃO DE DÚVIDAS:
   - Quando algum dado estiver borrado no OCR, truncado, ambíguo (ex.: data possivelmente invertida ou sigla obscura) ou ausente, adicione o nome do campo em doubtfulFields e escreva uma nota breve em notes.`;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  for (const img of payload.pageImages) {
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.dataBase64,
      },
    });
  }

  const promptLines = [
    `Arquivo: ${payload.fileName}`,
    payload.pageImages.length > 0
      ? `Foram anexadas ${payload.pageImages.length} página(s) em imagem para leitura visual/OCR.`
      : '',
    payload.rawText
      ? `Conteúdo textual/tabular extraído do arquivo:\n${payload.rawText}`
      : 'Extraia todos os comandantes diretamente das imagens anexadas.',
  ].filter(Boolean);

  parts.push({ text: promptLines.join('\n\n') });

  const response = await ai.models.generateContent({
    model: EXTRACT_MODEL,
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: COMMANDER_EXTRACT_SCHEMA,
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  let parsed: { records?: unknown } = {};
  try {
    parsed = JSON.parse(rawJson) as { records?: unknown };
  } catch {
    throw new Error('A resposta da IA não pôde ser interpretada como JSON válido.');
  }

  const rawRecords = Array.isArray(parsed.records) ? parsed.records : [];
  const normalized: ExtractedCommanderCandidate[] = [];

  for (const item of rawRecords) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const fullName = cleanText(rec.fullName, 160);
    const rank = cleanText(rec.rank, 60);
    const branch = cleanText(rec.branch, 80);
    const omName = cleanText(rec.omName, 180);
    const birthDay = clampInt(rec.birthDay, 1, 31);
    const birthMonth = clampInt(rec.birthMonth, 1, 12);
    const birthYear = clampInt(rec.birthYear, 1900, 2100);
    const birthDateRaw = cleanText(rec.birthDateRaw, 60);
    const notes = cleanText(rec.notes, 240);

    // Ignore completely empty ghost rows
    if (!fullName && !omName && !rank) continue;

    const rawDoubts = Array.isArray(rec.doubtfulFields) ? rec.doubtfulFields : [];
    const doubtSet = new Set<string>();
    for (const f of rawDoubts) {
      if (typeof f === 'string' && VALID_DOUBT_FIELDS.has(f)) {
        doubtSet.add(f);
      }
    }
    if (!fullName) doubtSet.add('fullName');
    if (!omName) doubtSet.add('omName');
    if (!birthDay) doubtSet.add('birthDay');
    if (!birthMonth) doubtSet.add('birthMonth');

    normalized.push({
      fullName,
      rank,
      branch,
      birthDay,
      birthMonth,
      birthYear,
      birthDateRaw,
      omName,
      doubtfulFields: Array.from(doubtSet),
      notes,
    });
  }

  return {
    providerUsed: 'gemini',
    modelUsed: EXTRACT_MODEL,
    records: normalized,
  };
}
