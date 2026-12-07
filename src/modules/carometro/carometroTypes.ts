import type { Timestamp } from 'firebase/firestore';

export interface CarometroConfig {
  id: 'main';
  title: string;
  leftEmblemUrl: string;
  rightEmblemUrl: string;
  sectionScope: 'siscom';
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: Timestamp;
}

export interface CarometroEntry {
  id: string;
  row: number;
  order: number;
  name: string;
  role: string;
  photoUrl: string;
  photoPositionY?: number;
  sectionScope: 'siscom';
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: Timestamp;
}

export const CAROMETRO_LIMITS = {
  TITLE_MAX: 120,
  NAME_MAX: 160,
  ROLE_MAX: 200,
  EMBLEM_URL_MAX: 180_000,
  PHOTO_URL_MAX: 220_000,
  MIN_ROW: 1,
  MAX_ROW: 20,
  MIN_ORDER: 1,
  MAX_ORDER: 50,
} as const;

export const DEFAULT_CAROMETRO_CONFIG: CarometroConfig = {
  id: 'main',
  title: 'SUBORDINAÇÃO',
  leftEmblemUrl: '/assets/brasao_1bimec.png',
  rightEmblemUrl: '/assets/brasao_exercito.png',
  sectionScope: 'siscom',
};

export const DEFAULT_CAROMETRO_ENTRIES: readonly CarometroEntry[] = [
  {
    id: 'cmd_01_eb',
    row: 1,
    order: 1,
    name: '**Gen Ex Tomás** Miguel Miné Ribeiro Paiva',
    role: 'Comandante do Exército Brasileiro',
    photoUrl: '/assets/carometro/cmd_tomas.png',
    photoPositionY: 20,
    sectionScope: 'siscom',
  },
  {
    id: 'cmd_02_cml',
    row: 2,
    order: 1,
    name: 'Gen Ex Pedro Celso Coelho **Montenegro**',
    role: 'Comandante do Comando Militar do Leste',
    photoUrl: '/assets/carometro/cmd_montenegro.jpg',
    photoPositionY: 18,
    sectionScope: 'siscom',
  },
  {
    id: 'cmd_03_1rm',
    row: 3,
    order: 1,
    name: '**Gen Div** Giovani **Moretto**',
    role: 'Comandante da 1ª Região Militar',
    photoUrl: '/assets/carometro/cmd_moretto.png',
    photoPositionY: 18,
    sectionScope: 'siscom',
  },
  {
    id: 'cmd_04_1de',
    row: 3,
    order: 2,
    name: '**Gen Div** Ricardo **Moussallem**',
    role: 'Comandante da 1ª Divisão de Exército',
    photoUrl: '/assets/carometro/cmd_moussallem.jpg',
    photoPositionY: 16,
    sectionScope: 'siscom',
  },
  {
    id: 'cmd_05_gue',
    row: 4,
    order: 1,
    name: '**Gen Bda Sergio** Ricardo Reis **Matos**',
    role: 'Comandante do Grupamento de Unidades Escola/9ª Brigada de Infantaria Motorizada',
    photoUrl: '/assets/carometro/cmd_sergio_matos.png',
    photoPositionY: 16,
    sectionScope: 'siscom',
  },
  {
    id: 'cmd_06_1bimec',
    row: 5,
    order: 1,
    name: '**Ten Cel** Alex **Ferreira Gomes** Júnior',
    role: 'Comandante do 1º Batalhão de Infantaria Mecanizado (Escola)',
    photoUrl: '/assets/carometro/cmd_ferreira_gomes.jpg',
    photoPositionY: 16,
    sectionScope: 'siscom',
  },
];

export interface FormattedSegment {
  text: string;
  bold: boolean;
}

/**
 * Parses `**bold**` markers into safe React-renderable segments without HTML injection.
 */
export function parseBoldSegments(raw: string): FormattedSegment[] {
  if (!raw) return [];
  const segments: FormattedSegment[] = [];
  const regex = /\*\*([^*]+)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: raw.slice(lastIndex, match.index), bold: false });
    }
    segments.push({ text: match[1], bold: true });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    segments.push({ text: raw.slice(lastIndex), bold: false });
  }

  return segments;
}

export function stripBoldMarkers(raw: string): string {
  return raw.replace(/\*\*/g, '');
}

export function groupEntriesByRow(
  entries: readonly CarometroEntry[]
): Array<{ row: number; items: CarometroEntry[] }> {
  const sorted = [...entries].sort((a, b) => {
    if (a.row !== b.row) return a.row - b.row;
    if (a.order !== b.order) return a.order - b.order;
    return a.id.localeCompare(b.id);
  });

  const groups = new Map<number, CarometroEntry[]>();
  for (const item of sorted) {
    const bucket = groups.get(item.row) ?? [];
    bucket.push(item);
    groups.set(item.row, bucket);
  }

  return Array.from(groups.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([row, items]) => ({ row, items }));
}
