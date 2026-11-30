import { GoogleGenAI, Type, type Schema } from '@google/genai';

export interface SpellcheckParagraphInput {
  index: number;
  text: string;
}

export interface SpellcheckIssue {
  id: string;
  paragraphIndex: number;
  original: string;
  suggestion: string;
  category: 'ortografia' | 'pontuacao' | 'concordancia' | 'espacamento';
  explanation: string;
}

export interface ReferenciaSpellcheckResult {
  providerUsed: 'gemini' | 'none';
  modelUsed: string;
  issues: SpellcheckIssue[];
}

const SPELLCHECK_MODEL = 'gemini-4-hydrogen';

const SPELLCHECK_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    issues: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          paragraphIndex: {
            type: Type.INTEGER,
            description: 'Índice exato do parágrafo recebido na entrada (0-based).',
          },
          original: {
            type: Type.STRING,
            description:
              'Trecho curto e exato (1 a 8 palavras) retirado literalmente do parágrafo original que contém o erro.',
          },
          suggestion: {
            type: Type.STRING,
            description: 'Trecho corrigido que substituirá exatamente o trecho original.',
          },
          category: {
            type: Type.STRING,
            enum: ['ortografia', 'pontuacao', 'concordancia', 'espacamento'],
            description: 'Tipo do problema encontrado.',
          },
          explanation: {
            type: Type.STRING,
            description: 'Motivo objetivo e curto em português (máximo 90 caracteres).',
          },
        },
        required: ['paragraphIndex', 'original', 'suggestion', 'category', 'explanation'],
      },
    },
  },
  required: ['issues'],
};

export function validateSpellcheckRequestBody(body: unknown):
  | { ok: true; paragraphs: SpellcheckParagraphInput[] }
  | { ok: false; status: number; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Corpo da requisição inválido.' };
  }
  const rawParagraphs = (body as { paragraphs?: unknown }).paragraphs;
  if (!Array.isArray(rawParagraphs) || rawParagraphs.length === 0) {
    return { ok: false, status: 400, error: 'Envie ao menos um parágrafo para revisão.' };
  }
  if (rawParagraphs.length > 120) {
    return { ok: false, status: 400, error: 'Limite máximo de 120 parágrafos por revisão.' };
  }

  let totalChars = 0;
  const paragraphs: SpellcheckParagraphInput[] = [];

  for (let i = 0; i < rawParagraphs.length; i++) {
    const item = rawParagraphs[i];
    if (!item || typeof item !== 'object') continue;
    const rawIdx = (item as { index?: unknown }).index;
    const rawText = (item as { text?: unknown }).text;
    const index = typeof rawIdx === 'number' && Number.isInteger(rawIdx) && rawIdx >= 0 ? rawIdx : i;
    const text = typeof rawText === 'string' ? rawText.trim() : '';
    if (!text) continue;
    if (text.length > 4000) {
      return { ok: false, status: 400, error: 'Um dos parágrafos excede o limite de 4.000 caracteres.' };
    }
    totalChars += text.length;
    if (totalChars > 45000) {
      return { ok: false, status: 400, error: 'O texto excede o limite de 45.000 caracteres.' };
    }
    paragraphs.push({ index, text });
  }

  if (paragraphs.length === 0) {
    return { ok: false, status: 400, error: 'Nenhum texto encontrado para revisar.' };
  }

  return { ok: true, paragraphs };
}

export async function reviewReferenciaSpellcheck(
  paragraphs: SpellcheckParagraphInput[]
): Promise<ReferenciaSpellcheckResult> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      providerUsed: 'none',
      modelUsed: '',
      issues: [],
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const formattedInput = paragraphs
    .map((p) => `[PARAGRAFO ${p.index}]\n${p.text}`)
    .join('\n\n');

  const systemInstruction = `Você é um revisor oficial de português brasileiro (norma culta do Exército Brasileiro) especializado em Referências Elogiosas militares.

REGRAS ESTRITAS:
1. Analise APENAS erros reais de:
   - ortografia e digitação (ex.: "SARNGETO" -> "SARGENTO", acentuação faltante, palavras coladas como "Comandantedo" -> "Comandante do", palavras omitidas evidentes como "No momento em se" -> "No momento em que se");
   - pontuação (vírgula separando sujeito de verbo, falta de ponto final em parágrafo completo, espaço antes de pontuação, falta de espaço após pontuação ou antes de parêntese);
   - concordância verbal/nominal e regência/crase claramente incorretas;
   - espaçamento indevido.
2. NÃO reescreva o estilo nem sugira sinônimos quando a frase já estiver gramaticalmente correta.
3. PRESERVE integralmente siglas, postos, graduações, nomes próprios e termos militares brasileiros legítimos: EB, OM, 1º BI Mec (Es), Sgt, 1º Sgt, 2º Sgt, 3º Sgt, ST, Subten, Cb, Sd, Ten, Cap, Maj, TC, Cel, Gen, Inf, Cia, Cia C, Bda, Bda Inf, GVA, PMT, EaD, BI, Cmt, S/1, S/2, S/3, S/4, COMSOC, Regimento Sampaio, Vila Militar, Guarnição, Subunidade, Unidade.
4. O campo "original" DEVE ser uma substring EXATA (caractere por caractere) presente no texto do respectivo parágrafo, curta (1 a 8 palavras), suficiente para substituição inequívoca.
5. Nunca retorne sugestões em que "original" seja igual a "suggestion".
6. Se não houver erros, retorne "issues": [].`;

  const response = await ai.models.generateContent({
    model: SPELLCHECK_MODEL,
    contents: `Revise os parágrafos abaixo de uma Referência Elogiosa:\n\n${formattedInput}`,
    config: {
      systemInstruction,
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: SPELLCHECK_RESPONSE_SCHEMA,
    },
  });

  const rawText = response.text || '{}';
  let parsed: { issues?: Array<Partial<SpellcheckIssue>> } = {};
  try {
    parsed = JSON.parse(rawText);
  } catch {
    parsed = { issues: [] };
  }

  const paraMap = new Map<number, string>(paragraphs.map((p) => [p.index, p.text]));
  const seen = new Set<string>();
  const cleanIssues: SpellcheckIssue[] = [];

  for (const item of parsed.issues || []) {
    const paragraphIndex = typeof item.paragraphIndex === 'number' ? item.paragraphIndex : -1;
    const paraText = paraMap.get(paragraphIndex);
    if (!paraText) continue;

    const original = typeof item.original === 'string' ? item.original : '';
    const suggestion = typeof item.suggestion === 'string' ? item.suggestion : '';
    if (!original || !suggestion || original === suggestion) continue;
    if (!paraText.includes(original)) continue;

    const category =
      item.category === 'ortografia' ||
      item.category === 'pontuacao' ||
      item.category === 'concordancia' ||
      item.category === 'espacamento'
        ? item.category
        : 'ortografia';

    const explanation =
      typeof item.explanation === 'string' && item.explanation.trim()
        ? item.explanation.trim().slice(0, 110)
        : 'Ajuste sugerido pela revisão ortográfica.';

    const dedupeKey = `${paragraphIndex}::${original}::${suggestion}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    cleanIssues.push({
      id: `ai-${paragraphIndex}-${cleanIssues.length}`,
      paragraphIndex,
      original,
      suggestion,
      category,
      explanation,
    });
  }

  return {
    providerUsed: 'gemini',
    modelUsed: SPELLCHECK_MODEL,
    issues: cleanIssues,
  };
}
