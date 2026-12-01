import { GoogleGenAI, Type, type Schema } from '@google/genai';

export interface ReconstructPageRequest {
  fileName: string;
  pageNumber: number;
  mimeType: string;
  dataBase64: string;
  rawTextHint?: string;
}

export interface ReconstructPageResponse {
  providerUsed: 'gemini';
  modelUsed: string;
  html: string;
  notes: string[];
}

const RECONSTRUCT_MODEL = 'gemini-4-hydrogen';
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_BASE64_CHARS = 5_000_000;
const MAX_HINT_CHARS = 30_000;

const RECONSTRUCT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    html: {
      type: Type.STRING,
      description:
        'HTML limpo e fiel ao layout visual da página (usando apenas p, h1, h2, h3, strong, em, u, ul, ol, li, table, thead, tbody, tr, th, td, br, span, div com estilos inline seguros de alinhamento, fonte, negrito, bordas de tabela e espaçamento). Nunca use script, style, iframe ou svg. Transcreva exatamente todo texto visível sem inventar nada.',
    },
    notes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Lista curta de observações objetivas em português sobre a leitura (ex.: partes borradas, assinaturas manuscritas ou carimbos que permaneceram visuais).',
    },
  },
  required: ['html', 'notes'],
};

export function validateReconstructPageBody(
  body: unknown
): { ok: true; payload: ReconstructPageRequest } | { ok: false; status: number; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Corpo da requisição inválido.' };
  }
  const obj = body as Record<string, unknown>;
  const fileName =
    typeof obj.fileName === 'string' && obj.fileName.trim()
      ? obj.fileName.trim().slice(0, 180)
      : 'documento';
  const pageNumber =
    typeof obj.pageNumber === 'number' && Number.isInteger(obj.pageNumber) && obj.pageNumber >= 1 && obj.pageNumber <= 500
      ? obj.pageNumber
      : 1;
  const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : '';
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return {
      ok: false,
      status: 400,
      error: 'Tipo de imagem não suportado para reconstrução (use PNG, JPEG ou WebP).',
    };
  }
  const rawBase64 = typeof obj.dataBase64 === 'string' ? obj.dataBase64.trim() : '';
  if (!rawBase64 || rawBase64.length > MAX_BASE64_CHARS) {
    return {
      ok: false,
      status: 400,
      error: 'Imagem da página ausente ou acima do limite permitido.',
    };
  }
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(rawBase64)) {
    return {
      ok: false,
      status: 400,
      error: 'Conteúdo Base64 da página inválido.',
    };
  }
  const rawTextHint =
    typeof obj.rawTextHint === 'string' ? obj.rawTextHint.slice(0, MAX_HINT_CHARS) : '';

  return {
    ok: true,
    payload: {
      fileName,
      pageNumber,
      mimeType,
      dataBase64: rawBase64.replace(/\s+/g, ''),
      rawTextHint,
    },
  };
}

export async function reconstructDocumentPageWithGemini(
  payload: ReconstructPageRequest
): Promise<ReconstructPageResponse> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'Chave do serviço de leitura inteligente não configurada no servidor.'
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

  const promptText = [
    `Você é um especialista em digitalização e fidelidade tipográfica de documentos oficiais e administrativos (Arquivo: ${payload.fileName}, Página ${payload.pageNumber}).`,
    'Analise a imagem da página fornecida e reconstrua EXATAMENTE o conteúdo textual e estrutural em HTML limpo e editável, preservando:',
    '1. Toda a hierarquia (cabeçalhos, títulos centralizados, subtítulos, parágrafos com recuo/alinhamento exato: left, center, right, justify).',
    '2. Todas as tabelas exatamente com suas colunas, linhas, células mescladas (colspan/rowspan), bordas (`border:1px solid #000;border-collapse:collapse;padding:4px 6px`) e cabeçalhos.',
    '3. Negrito (<strong>), itálico (<em>), sublinhado (<u>), listas (<ul>/<ol>) e quebras de linha fiéis ao original.',
    '4. NUNCA invente, resuma, traduza ou omita palavras, números, datas, nomes ou siglas.',
    '5. Retorne apenas HTML do corpo da página (sem <html>, <head>, <body>, <style> ou <script>).',
    payload.rawTextHint
      ? `\nTexto auxiliar extraído do PDF para conferência (use a imagem como verdade visual):\n${payload.rawTextHint}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: RECONSTRUCT_MODEL,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: payload.mimeType,
            data: payload.dataBase64,
          },
        },
        { text: promptText },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: RECONSTRUCT_SCHEMA,
    },
  });

  const rawJson = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawJson) as { html?: unknown; notes?: unknown };
  const html = typeof parsed.html === 'string' && parsed.html.trim() ? parsed.html.trim() : '<p><br></p>';
  const notes = Array.isArray(parsed.notes)
    ? parsed.notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 6)
    : [];

  return {
    providerUsed: 'gemini',
    modelUsed: RECONSTRUCT_MODEL,
    html,
    notes,
  };
}
