import { GoogleGenAI, Type, type Schema } from '@google/genai';

export interface ExtractedRoteiroPromocaoBulletin {
  sourceReference: string;
  transcriptionText: string;
}

export interface ExtractedRoteiroPromocaoMilitary {
  previousRank: string;
  newRank: string;
  branch: string;
  warName: string;
  fullName: string;
  criterionOrDate: string;
}

export interface ExtractRoteiroPromocaoResponse {
  providerUsed: 'gemini';
  modelUsed: string;
  bulletins: ExtractedRoteiroPromocaoBulletin[];
  promotedMilitary: ExtractedRoteiroPromocaoMilitary[];
}

export interface PageImagePayload {
  mimeType: string;
  dataBase64: string;
}

export interface ValidatedExtractRoteiroPromocaoBody {
  fileName: string;
  rawText: string;
  pageImages: PageImagePayload[];
}

const EXTRACT_MODEL = 'gemini-4-hydrogen';
const MAX_RAW_TEXT_CHARS = 120_000;
const MAX_PAGE_IMAGES = 12;
const MAX_IMAGE_BASE64_CHARS = 2_400_000;

const ROTEIRO_PROMOCAO_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    bulletins: {
      type: Type.ARRAY,
      description:
        'Lista ordenada de transcrições de Boletins, Portarias ou Aditamentos de promoção encontrados no documento, formatadas para leitura solene no roteiro de cerimônia militar. Se o arquivo contiver mais de uma Portaria ou mais de um ato de promoção (por exemplo, Portaria Nº 164 para 1º Sgt e Portaria Nº 165 para 2º Sgt), retorne um item separado para cada Portaria/ato.',
      items: {
        type: Type.OBJECT,
        properties: {
          sourceReference: {
            type: Type.STRING,
            description:
              'Identificação curta do boletim/portaria para etiqueta no editor (ex.: "BE — Portaria DGP/C Ex Nº 164, de 23/11/2026" ou "BI Nº 120, de 01/12/2026").',
          },
          transcriptionText: {
            type: Type.STRING,
            description:
              'Parágrafo único em CAIXA ALTA pronto para leitura em cerimônia militar, no padrão oficial do Exército Brasileiro: "CONFORME PUBLICADO NO BOLETIM DO EXÉRCITO, PORTARIA - DGP/C Ex Nº ..., DE ... O CHEFE DO DEPARTAMENTO GERAL DO PESSOAL, NO USO DA COMPETÊNCIA, RESOLVE PROMOVER POR MERECIMENTO, AO POSTO IMEDIATO, EM ..., OS ... AO POSTO/À GRADUAÇÃO DE ...". Preserve exatamente os números de boletim/portaria, datas, autoridade expedidora, critérios, postos/graduações e nomes constantes no documento enviado. Nunca invente números de boletim, portaria ou datas ausentes no arquivo.',
          },
        },
        required: ['sourceReference', 'transcriptionText'],
      },
    },
    promotedMilitary: {
      type: Type.ARRAY,
      description:
        'Relação ordenada de TODOS os militares promovidos encontrados no documento (na mesma ordem de antiguidade/apresentação do arquivo), para compor a chamada ao local de destaque do roteiro. Nunca pule nomes nem invente militares.',
      items: {
        type: Type.OBJECT,
        properties: {
          previousRank: {
            type: Type.STRING,
            description:
              'Posto ou graduação ANTERIOR à promoção em abreviação padrão do EB em caixa alta (ex.: "3º SGT", "2º SGT", "1º SGT", "SD", "CB", "2º TEN", "1º TEN", "CAP", "MAJ"). Vazio "" se não constar nem puder ser inferido com segurança.',
          },
          newRank: {
            type: Type.STRING,
            description:
              'NOVO posto ou graduação obtido com a promoção, em abreviação padrão do EB em caixa alta (ex.: "1º SGT", "2º SGT", "3º SGT", "ST", "CB", "1º TEN", "CAP", "MAJ", "TEN CEL"). Este campo será exibido na chamada ao local de destaque (ex.: "1º SGT LUIS CLAUDIO").',
          },
          branch: {
            type: Type.STRING,
            description:
              'Arma, quadro ou serviço se constar explicitamente (ex.: "INF", "CAV", "ART", "ENG", "COM", "INT", "MB", "SAU", "QE"). Vazio "" se ausente.',
          },
          warName: {
            type: Type.STRING,
            description:
              'Nome de guerra em CAIXA ALTA sem posto/graduação (ex.: "LUIS CLAUDIO", "GABRIELLI MARANHÃO", "PACIFICO"). Quando o documento usar negrito (**...**), sublinhado, coluna "Nome de Guerra" ou já trouxer diretamente o nome de guerra (como em portarias/roteiros), extraia esse nome de guerra exato. Se houver apenas nome completo sem destaque de nome de guerra, deixe "".',
          },
          fullName: {
            type: Type.STRING,
            description:
              'Nome completo do militar em CAIXA ALTA sem posto/graduação, sem arma/QM, sem numeração e sem asteriscos "**". Se o documento trouxer apenas o nome de guerra, repita-o aqui também.',
          },
          criterionOrDate: {
            type: Type.STRING,
            description:
              'Critério e/ou data da promoção se constar no documento (ex.: "POR MERECIMENTO, EM 1º DE DEZEMBRO DE 2026" ou "POR ANTIGUIDADE, A CONTAR DE 1º DE DEZEMBRO DE 2026"). Vazio "" se ausente.',
          },
        },
        required: [
          'previousRank',
          'newRank',
          'branch',
          'warName',
          'fullName',
          'criterionOrDate',
        ],
      },
    },
  },
  required: ['bulletins', 'promotedMilitary'],
};

export function validateExtractRoteiroPromocaoBody(
  body: unknown
):
  | { ok: true; payload: ValidatedExtractRoteiroPromocaoBody }
  | { ok: false; status: number; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Corpo da requisição inválido.' };
  }

  const obj = body as Record<string, unknown>;
  const fileName =
    typeof obj.fileName === 'string' && obj.fileName.trim()
      ? obj.fileName.trim().slice(0, 180)
      : 'boletim_promocao';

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

export async function extractRoteiroPromocaoWithGemini(
  payload: ValidatedExtractRoteiroPromocaoBody
): Promise<ExtractRoteiroPromocaoResponse> {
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

  const systemInstruction = `Você é um especialista em Cerimonial Militar e Boletins/Portarias de Promoção do Exército Brasileiro (EB), atuando na Seção de Comunicação Social do 1º BI Mec (Es) — Regimento Sampaio.
Sua tarefa é analisar o documento enviado (Boletim do Exército, Boletim Interno, Aditamento, Portaria DGP/C Ex, Portaria do Comandante, relação de promovidos em PDF, Word, LibreOffice, Excel, CSV, TXT ou imagem/foto escaneada) e extrair DUAS coisas em conjunto:

1. A RELAÇÃO COMPLETA DOS MILITARES PROMOVIDOS ("promotedMilitary"):
   - Extraia TODOS os militares promovidos encontrados no documento, sem pular nenhum, mantendo a ordem original (geralmente do maior posto/graduação ao menor).
   - Ignore autoridades que apenas assinam o boletim/portaria (ex.: Chefe do DGP, Comandante do Exército, Comandante da OM) e ignore cabeçalhos, rodapés, CPF, identidade militar, Prec-CP e subunidades.
   - Em "newRank", informe SEMPRE o NOVO posto/graduação que o militar recebeu com a promoção, em abreviação padrão do EB em caixa alta:
     - Exemplos: se a portaria promove "o 2º Sgt LUIS CLAUDIO ao posto/graduação de Primeiro-Sargento", então previousRank = "2º SGT" e newRank = "1º SGT".
     - Se promove "o 3º Sgt GABRIEL a Segundo-Sargento", então previousRank = "3º SGT" e newRank = "2º SGT".
     - Se promove "o Sd EV ... à graduação de Cabo", então previousRank = "SD" e newRank = "CB".
     - Se promove "o 1º Ten ... ao posto de Capitão", então previousRank = "1º TEN" e newRank = "CAP".
   - Em "warName", extraia o nome de guerra quando houver destaque em negrito (**...**), sublinhado, coluna "Nome de Guerra" ou quando o próprio documento já trouxer o nome de guerra curto (ex.: "LUIS CLAUDIO", "GABRIELLI MARANHÃO"). Se houver apenas nome completo sem destaque, deixe warName = "".
   - Em "fullName", informe o nome completo limpo em CAIXA ALTA (ou o nome encontrado no documento se não houver nome completo).

2. A TRANSCRIÇÃO SOLENE DO BOLETIM / PORTARIA ("bulletins"):
   - Gere um parágrafo de transcrição pronto para ser lido em voz alta na cerimônia de promoção, seguindo exatamente o modelo oficial do Regimento Sampaio:
     "CONFORME PUBLICADO NO BOLETIM DO EXÉRCITO, PORTARIA - DGP/C Ex Nº 164, DE 23 DE NOVEMBRO DE 2026. O CHEFE DO DEPARTAMENTO GERAL DO PESSOAL, NO USO DA COMPETÊNCIA, RESOLVE PROMOVER POR MERECIMENTO, AO POSTO IMEDIATO, EM 1º DE DEZEMBRO DE 2026, O 2º SGT LUIS CLAUDIO E 2º SGT PACIFICO AO POSTO DE PRIMEIRO SARGENTO."
   - Se o documento for um Boletim Interno (BI), Boletim do Exército (BE), Boletim de Acesso Restrito (BAR) ou Portaria do Comandante da OM/Brigada/RM, adapte fielmente a abertura conforme o documento real (ex.: "CONFORME PUBLICADO NO BOLETIM INTERNO Nº 182, DE 1º DE DEZEMBRO DE 2026, DO 1º BATALHÃO DE INFANTARIA MECANIZADO (ESCOLA)...").
   - Se o documento contiver MÚLTIPLAS portarias ou múltiplos grupos/atos de promoção separados (ex.: Portaria Nº 164 promovendo a 1º Sgt e Portaria Nº 165 promovendo a 2º Sgt), retorne UM item em "bulletins" para CADA portaria/ato, na ordem em que aparecem.
   - Se o documento contiver militares de várias OMs (como um Boletim do Exército extenso), inclua na transcrição apenas os militares presentes no recorte enviado; se o arquivo enviado for um recorte específico do Batalhão/OM, liste todos os militares promovidos naquele ato.
   - Revise acentuação correta em português (CERIMÔNIA, COMPETÊNCIA, EXÉRCITO, MÉRITO, PROMOÇÃO, 1º, 2º, 3º) mantendo o texto em CAIXA ALTA.
   - NUNCA invente números de Boletim, Portaria, datas ou nomes que não estejam no arquivo enviado.`;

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
    `Arquivo enviado: ${payload.fileName}`,
    payload.pageImages.length > 0
      ? `Foram anexadas ${payload.pageImages.length} página(s) em imagem para leitura visual/OCR (observe negrito ou sublinhado nos nomes, pois indicam o Nome de Guerra).`
      : '',
    payload.rawText
      ? `Conteúdo extraído do arquivo (trechos entre **...** indicam texto em negrito no documento original):\n${payload.rawText}`
      : 'Extraia os dados do boletim/portaria e todos os militares promovidos diretamente das imagens anexadas.',
  ].filter(Boolean);

  parts.push({ text: promptLines.join('\n\n') });

  const response = await ai.models.generateContent({
    model: EXTRACT_MODEL,
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: ROTEIRO_PROMOCAO_SCHEMA,
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  let parsed: {
    bulletins?: unknown;
    promotedMilitary?: unknown;
  } = {};

  try {
    parsed = JSON.parse(rawJson) as {
      bulletins?: unknown;
      promotedMilitary?: unknown;
    };
  } catch {
    throw new Error('A resposta da IA não pôde ser interpretada como JSON válido.');
  }

  const rawBulletins = Array.isArray(parsed.bulletins) ? parsed.bulletins : [];
  const bulletins: ExtractedRoteiroPromocaoBulletin[] = [];
  for (const item of rawBulletins) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const transcriptionText = cleanText(rec.transcriptionText, 6000);
    if (!transcriptionText) continue;
    const sourceReference =
      cleanText(rec.sourceReference, 180) || `Boletim extraído (${payload.fileName})`;
    bulletins.push({
      sourceReference,
      transcriptionText,
    });
  }

  const rawMilitary = Array.isArray(parsed.promotedMilitary) ? parsed.promotedMilitary : [];
  const promotedMilitary: ExtractedRoteiroPromocaoMilitary[] = [];
  for (const item of rawMilitary) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const fullName = cleanText(rec.fullName, 160);
    const warName = cleanText(rec.warName, 100);
    const newRank = cleanText(rec.newRank, 40);
    const previousRank = cleanText(rec.previousRank, 40);
    const branch = cleanText(rec.branch, 40);
    const criterionOrDate = cleanText(rec.criterionOrDate, 160);

    if (!fullName && !warName) continue;

    promotedMilitary.push({
      previousRank,
      newRank,
      branch,
      warName,
      fullName: fullName || warName,
      criterionOrDate,
    });
  }

  return {
    providerUsed: 'gemini',
    modelUsed: EXTRACT_MODEL,
    bulletins,
    promotedMilitary,
  };
}
