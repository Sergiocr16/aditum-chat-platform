import { EMOJI_DATA, FLAG_CODES } from './emojiData';
import type { Idioma } from './types';

/**
 * Emojis for the message box's picker, with names to search them by.
 * Shared by the widget and the console so both offer the same set.
 */
export interface EmojiItem {
  emoji: string;
  nombre: Record<Idioma, string>;
  /** Normalized text the search looks in: both languages, whichever the person writes in. */
  busqueda: string;
}

export interface EmojiCategory {
  id: string;
  label: Record<Idioma, string>;
  /** Material Symbols icon for its tab. */
  icono: string;
  emojis: EmojiItem[];
}

/** Quick reactions of a message's menu. */
export const EMOJI_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

const CATEGORIAS: [keyof typeof EMOJI_DATA, string, string, string][] = [
  ['smileys', 'mood', 'Emoticonos y personas', 'Smileys & people'],
  ['nature', 'emoji_nature', 'Animales y naturaleza', 'Animals & nature'],
  ['food', 'emoji_food_beverage', 'Comida y bebida', 'Food & drink'],
  ['activities', 'sports_basketball', 'Actividades', 'Activities'],
  ['travel', 'directions_car', 'Viajes y lugares', 'Travel & places'],
  ['objects', 'lightbulb', 'Objetos', 'Objects'],
  ['symbols', 'emoji_symbols', 'Símbolos', 'Symbols'],
  ['flags', 'flag', 'Banderas', 'Flags'],
];

/** Lowercase and without accents. */
function normalizar(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function banderas(): EmojiItem[] {
  const nombres = (idioma: Idioma) => {
    try {
      return new Intl.DisplayNames([idioma], { type: 'region' });
    } catch {
      return null; // Old browser: the flags are there, only without a name.
    }
  };
  const es = nombres('es');
  const en = nombres('en');
  return FLAG_CODES.split(' ').map((code) => {
    const nombre = { es: es?.of(code) ?? code, en: en?.of(code) ?? code };
    return {
      emoji: String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)),
      nombre,
      busqueda: normalizar(`bandera flag ${nombre.es} ${nombre.en}`),
    };
  });
}

let categorias: EmojiCategory[] | null = null;

/** Built the first time the picker opens, not when the page loads. */
export function emojiCategories(): EmojiCategory[] {
  categorias ??= CATEGORIAS.map(([id, icono, es, en]) => ({
    id,
    icono,
    label: { es, en },
    emojis: EMOJI_DATA[id]
      .split('\n')
      .map((linea) => {
        const [emoji = '', nombreEs = '', tagsEs = '', nombreEn = '', tagsEn = ''] = linea.split('|');
        return {
          emoji,
          nombre: { es: nombreEs, en: nombreEn },
          busqueda: normalizar(`${nombreEs} ${tagsEs} ${nombreEn} ${tagsEn}`),
        };
      })
      .concat(id === 'flags' ? banderas() : []),
  }));
  return categorias;
}

/** Emojis with a word starting with each word typed; accents don't matter. */
export function searchEmojis(texto: string): EmojiItem[] {
  const palabras = normalizar(texto).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [];
  return emojiCategories()
    .flatMap((c) => c.emojis)
    .filter((e) => palabras.every((p) => ` ${e.busqueda}`.includes(` ${p}`)));
}

const RECIENTES_KEY = 'aditum-emojis-recientes';
const RECIENTES_MAX = 24;

type Almacen = { getItem(k: string): string | null; setItem(k: string, v: string): void };

/** The browser may block storage (private mode, or a widget host's policy): then there are no recents. */
function almacen(): Almacen | null {
  try {
    return (globalThis as { localStorage?: Almacen }).localStorage ?? null;
  } catch {
    return null;
  }
}

export function recentEmojis(): string[] {
  try {
    const guardados: unknown = JSON.parse(almacen()?.getItem(RECIENTES_KEY) ?? '[]');
    return Array.isArray(guardados) ? guardados.filter((e): e is string => typeof e === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberEmoji(emoji: string): void {
  try {
    const lista = [emoji, ...recentEmojis().filter((e) => e !== emoji)].slice(0, RECIENTES_MAX);
    almacen()?.setItem(RECIENTES_KEY, JSON.stringify(lista));
  } catch {
    // Not saved: the picker works the same.
  }
}
