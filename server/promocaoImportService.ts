import { GoogleGenAI, Type, type Schema } from '@google/genai';

export interface ExtractedPromocaoCandidate {
  postoGraduacao: string;
  armaQuadro: string;
  nomeCompleto: string;
  nomeGuerra: string;
  dateText: string;
}

export interface ExtractPromocoesResponse {
  providerUsed: 'gemini';
  modelUsed: string;
  detectedDateText: string;
  detectedPostoGraduacao: string;
  records: ExtractedPromocaoCandidate[];
}

export interface PageImagePayload {
  mimeType: string;
  dataBase64: string;
}

export interface ValidatedExtractPromocoesBody {
  fileName: string;
  rawText: string;
  pageImages: PageImagePayload[];
}

const EXTRACT_MODEL = 'gemini-4-hydrogen';
const MAX_RAW_TEXT_CHARS = 120_000;
const MAX_PAGE_IMAGES = 12;
const MAX_IMAGE_BASE64_CHARS = 2_400_000;

const PROMOCAO_EXTRACT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    detectedDateText: {
      type: Type.STRING,
      description:
        'Data geral da promoção encontrada no cabeçalho/texto do documento, formatada como "Quartel na Vila Militar, RJ, <dia> de <Mês com inicial maiúscula> de <ano>" (ex.: "Quartel na Vila Militar, RJ, 1º de Dezembro de 2026" ou "Quartel na Vila Militar, RJ, 25 de Agosto de 2026"). Vazio "" se não constar data no documento.',
    },
    detectedPostoGraduacao: {
      type: Type.STRING,
      description:
        'Posto ou graduação comum se o documento inteiro tratar da promoção para um único posto/graduação (ex.: "Cb", "3º Sgt", "Cap"). Vazio "" se variado ou não informado.',
    },
    records: {
      type: Type.ARRAY,
      description:
        'Lista ordenada de TODOS os militares encontrados no documento para geração de cartões de promoção. Nunca pule nomes nem invente dados inexistentes.',
      items: {
        type: Type.OBJECT,
        properties: {
          postoGraduacao: {
            type: Type.STRING,
            description:
              'Posto ou graduação do militar promovido (ex.: "Cb", "3º Sgt", "2º Sgt", "1º Sgt", "ST", "2º Ten", "1º Ten", "Cap", "Maj", "TC", "Cel"). Se o cabeçalho indicar promoção de todos à graduação de Cabo, use "Cb" para cada militar. Vazio "" se não constar no documento.',
          },
          armaQuadro: {
            type: Type.STRING,
            description:
              'Arma, quadro ou qualificação militar (ex.: "Inf", "Cav", "Art", "Eng", "Com", "Int", "MB", "QMB", "Sau", "QE", "Mus"). Vazio "" se não constar.',
          },
          nomeCompleto: {
            type: Type.STRING,
            description:
              'Nome completo do militar sem posto/graduação, sem arma/QM e sem marcações como ** ou numeração. Vazio "" apenas se ausente.',
          },
          nomeGuerra: {
            type: Type.STRING,
            description:
              'Nome de guerra do militar SOMENTE se estiver explicitamente indicado no documento (por coluna "Nome de Guerra", texto em negrito **...**, sublinhado, parênteses ou destaque visual na imagem). Vazio "" se o documento trouxer apenas o nome completo sem destacar nome de guerra.',
          },
          dateText: {
            type: Type.STRING,
            description:
              'Data específica de promoção deste militar formatada como "Quartel na Vila Militar, RJ, <dia> de <Mês> de <ano>" caso haja data individual diferente da geral; caso contrário vazio "".',
          },
        },
        required: [
          'postoGraduacao',
          'armaQuadro',
          'nomeCompleto',
          'nomeGuerra',
          'dateText',
        ],
      },
    },
  },
  required: ['detectedDateText', 'detectedPostoGraduacao', 'records'],
};

export function validateExtractPromocoesBody(
  body: unknown
):
  | { ok: true; payload: ValidatedExtractPromocoesBody }
  | { ok: false; status: number; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Corpo da requisição inválido.' };
  }

  const obj = body as Record<string, unknown>;
  const fileName =
    typeof obj.fileName === 'string' && obj.fileName.trim()
      ? obj.fileName.trim().slice(0, 180)
      : 'relacao_promocao';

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

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export async function extractPromocoesWithGemini(
  payload: ValidatedExtractPromocoesBody
): Promise<ExtractPromocoesResponse> {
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

  const systemInstruction = `Você é um analista especializado em relações militares de promoção do Exército Brasileiro (EB).
Sua tarefa é ler documentos (PDF, Word, LibreOffice, Excel, CSV, TXT ou imagens/fotos de boletins e relações) contendo listas de militares promovidos (ex.: promoção de Cabos, Sargentos, Oficiais) e extrair TODOS os militares encontrados para gerar cartões individuais de promoção.

REGRAS RIGOROSAS:
1. EXTRAIA TODOS OS MILITARES SEM PULAR NENHUM:
   - Se a relação tiver 30, 50 ou 100 cabos, retorne TODOS na ordem original.
   - Ignore linhas de cabeçalho, títulos de seção, rodapés, assinaturas de autoridade que assina o boletim, numeração de ordem (1., 2., 01 -), IDT/CPF/Prec-CP e subunidade (1ª Cia, CCAp, etc.).
2. CAMPOS E DESTAQUE DE NOME DE GUERRA:
   - postoGraduacao: abreviação padrão do EB (ex.: "Cb", "3º Sgt", "2º Sgt", "1º Sgt", "ST", "2º Ten", "1º Ten", "Cap", "Maj", "TC", "Cel"). Se o documento mencionar "a graduação de Cabo" ou "promovidos à graduação de Cb" no título/enunciado, preencha "Cb" em detectedPostoGraduacao e em postoGraduacao dos militares promovidos a Cabo. Se o documento listar apenas nomes sem posto/graduação, deixe "".
   - armaQuadro: somente se constar explicitamente (ex.: "Inf", "Com", "Int", "MB", "Sau", "QE", "Mus"). Não confunda com subunidade (1ª Cia, Btl) nem com QM numérica se não for sigla de arma/quadro. Se não constar, deixe "".
   - nomeCompleto: nome completo limpo, sem posto/graduação, sem arma/quadro, sem números de ordem e sem asteriscos "**".
   - nomeGuerra: quando o texto enviado contiver trechos destacados entre **asteriscos duplos** dentro de um nome (ex.: "LUCAS **FERREIRA** DA SILVA" ou "**JOÃO** CARLOS **SILVA**"), ou houver uma coluna "Nome de Guerra" / "NG", ou o nome de guerra estiver em negrito/sublinhado na imagem, extraia exatamente esse nome de guerra (ex.: "FERREIRA" ou "JOÃO SILVA"). Se o arquivo trouxer apenas nomes completos simples sem nenhuma indicação de nome de guerra, retorne nomeGuerra: "" (NUNCA invente ou chute um nome de guerra).
3. DATA DA PROMOÇÃO:
   - Se o documento mencionar a data da promoção (ex.: "a contar de 1º de dezembro de 2026", "em 25/08/2026"), formate em detectedDateText como "Quartel na Vila Militar, RJ, <dia> de <Mês com inicial maiúscula> de <ano>".
   - Se não houver data explícita no documento, retorne "".`;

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
      ? `Foram anexadas ${payload.pageImages.length} página(s) em imagem para leitura visual/OCR (observe palavras em negrito ou sublinhadas nos nomes, pois no Exército elas indicam o Nome de Guerra).`
      : '',
    payload.rawText
      ? `Conteúdo extraído do arquivo (trechos entre **...** indicam texto em negrito no documento original):\n${payload.rawText}`
      : 'Extraia todos os militares diretamente das imagens anexadas.',
  ].filter(Boolean);

  parts.push({ text: promptLines.join('\n\n') });

  const response = await ai.models.generateContent({
    model: EXTRACT_MODEL,
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: PROMOCAO_EXTRACT_SCHEMA,
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  let parsed: {
    detectedDateText?: unknown;
    detectedPostoGraduacao?: unknown;
    records?: unknown;
  } = {};
  try {
    parsed = JSON.parse(rawJson) as {
      detectedDateText?: unknown;
      detectedPostoGraduacao?: unknown;
      records?: unknown;
    };
  } catch {
    throw new Error('A resposta da IA não pôde ser interpretada como JSON válido.');
  }

  const detectedDateText = cleanText(parsed.detectedDateText, 120);
  const detectedPostoGraduacao = cleanText(parsed.detectedPostoGraduacao, 40);
  const rawRecords = Array.isArray(parsed.records) ? parsed.records : [];
  const normalized: ExtractedPromocaoCandidate[] = [];

  for (const item of rawRecords) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const nomeCompleto = cleanText(rec.nomeCompleto, 160);
    const nomeGuerra = cleanText(rec.nomeGuerra, 80);
    const postoGraduacao = cleanText(rec.postoGraduacao, 40) || detectedPostoGraduacao;
    const armaQuadro = cleanText(rec.armaQuadro, 40);
    const dateText = cleanText(rec.dateText, 120);

    if (!nomeCompleto && !nomeGuerra) continue;

    normalized.push({
      postoGraduacao,
      armaQuadro,
      nomeCompleto,
      nomeGuerra,
      dateText,
    });
  }

  return {
    providerUsed: 'gemini',
    modelUsed: EXTRACT_MODEL,
    detectedDateText,
    detectedPostoGraduacao,
    records: normalized,
  };
}
