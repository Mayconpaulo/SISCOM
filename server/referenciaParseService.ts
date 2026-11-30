import { GoogleGenAI, Type, type Schema } from '@google/genai';

export interface ParsedReferenciaResult {
  providerUsed: 'gemini' | 'none';
  modelUsed: string;
  postoGrad: string;
  qm: string;
  nomeCompleto: string;
  elogioCategory: string;
  paragraphs: string[];
  closingMotto: string;
  signerName: string;
  signerRole: string;
  dateCity: string;
  dateIso: string;
}

const PARSE_MODEL = 'gemini-4-hydrogen';

const PARSE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    postoGrad: {
      type: Type.STRING,
      description:
        'Posto ou graduação do militar homenageado padronizado em maiúsculas abreviadas do Exército Brasileiro (ex.: 1º SGT, 2º SGT, 3º SGT, ST, CB, SD, 1º TEN, 2º TEN, CAP, MAJ, TC, CEL). Vazio se não encontrado.',
    },
    qm: {
      type: Type.STRING,
      description:
        'QM / QMS / Arma / Quadro / Serviço do militar homenageado extraído do texto, padronizado em sigla militar (ex.: INF, COM, CAV, ART, ENG, INT, MB, QMB, SAU, MÚS, AV, QAO, QCO, QEM, ou código numérico como 07/01 se houver). Converta menções por extenso como "de Infantaria" -> "INF", "de Comunicações" -> "COM", "de Cavalaria" -> "CAV", "de Artilharia" -> "ART", "de Engenharia" -> "ENG", "de Material Bélico" -> "MB", "de Intendência" -> "INT", "de Saúde" -> "SAU", "Músico" -> "MÚS". Vazio se não encontrado.',
    },
    nomeCompleto: {
      type: Type.STRING,
      description:
        'Nome completo (ou nome disponível) do militar homenageado em MAIÚSCULAS, sem repetir posto/graduação nem QM. Vazio se não encontrado.',
    },
    elogioCategory: {
      type: Type.STRING,
      description:
        'Categoria para o título do elogio em MAIÚSCULAS: SARGENTO, CABO, SOLDADO, SUBTENENTE, ASPIRANTE, OFICIAL ou MILITAR.',
    },
    paragraphs: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Lista ordenada de TODOS os parágrafos do corpo da Referência Elogiosa. Preserve integralmente o texto original de cada parágrafo, apenas unindo quebras de linha artificiais no meio de frases. NÃO inclua cabeçalhos de capa, "REFERÊNCIA ELOGIOSA", linha "ELOGIO DE ...", nem assinatura/rodapé final.',
    },
    closingMotto: {
      type: Type.STRING,
      description:
        'Frase/grito de encerramento caso exista explicitamente no texto (ex.: "Leões de Guerra! Aço – SAMPAIO!"). Vazio se não houver.',
    },
    signerName: {
      type: Type.STRING,
      description:
        'Nome e posto de quem assina caso conste explicitamente no final do texto. Vazio se não houver.',
    },
    signerRole: {
      type: Type.STRING,
      description:
        'Cargo/função de quem assina caso conste explicitamente no final do texto. Vazio se não houver.',
    },
    dateCity: {
      type: Type.STRING,
      description: 'Cidade da data caso conste explicitamente no final do texto. Vazio se não houver.',
    },
    dateIso: {
      type: Type.STRING,
      description:
        'Data no formato YYYY-MM-DD caso conste explicitamente no final do texto (ex.: "12 de novembro de 2026" -> "2026-11-12"). Vazio se não houver.',
    },
  },
  required: [
    'postoGrad',
    'qm',
    'nomeCompleto',
    'elogioCategory',
    'paragraphs',
    'closingMotto',
    'signerName',
    'signerRole',
    'dateCity',
    'dateIso',
  ],
};

export function validateParseReferenciaBody(body: unknown):
  | { ok: true; rawText: string; fileName: string }
  | { ok: false; status: number; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Corpo da requisição inválido.' };
  }
  const rawText = (body as { rawText?: unknown }).rawText;
  const fileName = (body as { fileName?: unknown }).fileName;
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, status: 400, error: 'O arquivo enviado não contém texto legível.' };
  }
  if (rawText.length > 80_000) {
    return {
      ok: false,
      status: 400,
      error: 'O arquivo excede o limite de 80.000 caracteres para extração.',
    };
  }
  return {
    ok: true,
    rawText: rawText.trim(),
    fileName: typeof fileName === 'string' ? fileName.slice(0, 160) : 'arquivo.txt',
  };
}

export async function parseReferenciaFromRawText(
  rawText: string,
  fileName: string
): Promise<ParsedReferenciaResult> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      providerUsed: 'none',
      modelUsed: '',
      postoGrad: '',
      qm: '',
      nomeCompleto: '',
      elogioCategory: '',
      paragraphs: [],
      closingMotto: '',
      signerName: '',
      signerRole: '',
      dateCity: '',
      dateIso: '',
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

  const systemInstruction = `Você é um especialista em documentação militar do Exército Brasileiro (EB).
Sua tarefa é receber o conteúdo bruto de um arquivo de texto (que pode estar desformatado, com quebras de linha quebradas, cabeçalhos misturados, etc.) e extrair estruturadamente os dados de uma Referência Elogiosa.

REGRAS CRÍTICAS:
1. IDENTIFICAÇÃO DO MILITAR E QM:
   - Extraia com máxima precisão o Posto/Graduação (postoGrad), a QM/QMS/Arma/Quadro/Serviço (qm) e o Nome Completo (nomeCompleto) do militar homenageado.
   - Procure tanto no título/cabeçalho quanto no corpo do texto (ex.: "o 1º Sgt de Infantaria Robson dos Santos Barbosa", "QM: Inf", "QMS Comunicações", "2º Sgt Com Fulano", "Cb MB Beltrano", "QM 07/01", etc.).
   - Padronize postoGrad: 1º SGT, 2º SGT, 3º SGT, ST, CB, SD, ASP, 2º TEN, 1º TEN, CAP, MAJ, TC, CEL.
   - Padronize qm: INF (Infantaria), COM (Comunicações), CAV (Cavalaria), ART (Artilharia), ENG (Engenharia), INT (Intendência), MB (Material Bélico), QMB, SAU (Saúde), MÚS (Música), AV (Aviação), QAO, QCO, QEM, ou a sigla/código exato presente no texto (ex.: "MNT VTR AUTO", "07/01").
   - Nunca invente um nome ou QM que não esteja no texto ou no nome do arquivo. Se realmente não existir no texto, retorne string vazia "".
2. CORPO DA REFERÊNCIA ELOGIOSA (paragraphs):
   - Extraia TODOS os parágrafos do texto elogioso integralmente, sem resumir e sem omitir frases!
   - Una quebras de linha artificiais no meio de um mesmo parágrafo, mantendo cada parágrafo completo e bem separado.
   - Remova apenas títulos duplicados de capa ("1º Batalhão...", "REGIMENTO SAMPAIO", "REFERÊNCIA ELOGIOSA", "ELOGIO DE ..."), bem como o bloco final de assinatura/data/rodapé (pois esses vão nos campos próprios).
3. FECHO (closingMotto, signerName, signerRole, dateCity, dateIso):
   - Preencha SOMENTE se aparecer explicitamente no texto enviado; caso contrário, retorne "".`;

  const response = await ai.models.generateContent({
    model: PARSE_MODEL,
    contents: `Nome do arquivo: ${fileName}\n\nConteúdo do arquivo:\n${rawText}`,
    config: {
      systemInstruction,
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: PARSE_RESPONSE_SCHEMA,
    },
  });

  const rawJson = response.text || '{}';
  let parsed: Partial<ParsedReferenciaResult> = {};
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    parsed = {};
  }

  const cleanStr = (v: unknown, maxLen: number): string =>
    typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, maxLen) : '';

  const paragraphs = Array.isArray(parsed.paragraphs)
    ? parsed.paragraphs
        .map((p) => (typeof p === 'string' ? p.replace(/\s+/g, ' ').trim() : ''))
        .filter((p) => p.length > 0)
    : [];

  const rawIso = cleanStr(parsed.dateIso, 16);
  const validIso = /^\d{4}-\d{2}-\d{2}$/.test(rawIso) ? rawIso : '';

  return {
    providerUsed: 'gemini',
    modelUsed: PARSE_MODEL,
    postoGrad: cleanStr(parsed.postoGrad, 40).toUpperCase(),
    qm: cleanStr(parsed.qm, 40).toUpperCase(),
    nomeCompleto: cleanStr(parsed.nomeCompleto, 140).toUpperCase(),
    elogioCategory: cleanStr(parsed.elogioCategory, 40).toUpperCase(),
    paragraphs,
    closingMotto: cleanStr(parsed.closingMotto, 160),
    signerName: cleanStr(parsed.signerName, 120),
    signerRole: cleanStr(parsed.signerRole, 180),
    dateCity: cleanStr(parsed.dateCity, 80),
    dateIso: validIso,
  };
}
