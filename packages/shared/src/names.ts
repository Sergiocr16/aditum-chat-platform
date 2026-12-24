// People's names. Host apps often send them in capitals ("DIEGO ROJAS"), and they're copied all over
// (conversations, messages, tickets), so they're fixed on the way in and again when read.

/** Particles that stay in lowercase inside a name: "María de los Ángeles". */
const PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y']);

/** Words all in capitals or all in lowercase get only their first letter in capitals; "McKenzie" stays as written. */
export function personName(name: string): string {
  if (name.includes('@')) return name; // an email standing in for the name
  return name
    .trim()
    .split(/\s+/)
    .map((word, i) => {
      const lower = word.toLowerCase();
      if (word !== lower && word !== word.toUpperCase()) return word;
      if (i > 0 && PARTICLES.has(lower)) return lower;
      return lower.replace(/(^|[^\p{L}\p{M}])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
    })
    .join(' ');
}

/** To greet someone. */
export function firstName(name: string | null | undefined): string {
  return personName(name ?? '').split(' ')[0] ?? '';
}

const NAME_FIELDS = new Set(['contactNombre', 'asignadoNombre', 'senderNombre', 'senderName', 'porNombre', 'resueltaNombre']);
/** Objects that are a person, with their name in `nombre`. */
const PERSON_FIELDS = new Set(['sender', 'por', 'autor', 'by', 'requestedBy', 'rehearsedBy']);

type Fields = Record<string, unknown>;
const isPlain = (v: unknown): v is Fields =>
  typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;
/** The bot and the automatic replies sign with a name chosen in the settings. */
const isPerson = (v: Fields) => v.tipo !== 'bot' && v.id !== 'sistema' && v.senderTipo !== 'bot' && v.senderId !== 'sistema';
const fixName = (v: Fields): Fields => (typeof v.nombre === 'string' && isPerson(v) ? { ...v, nombre: personName(v.nombre) } : v);

function walk(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(walk);
  if (!isPlain(value)) return value;
  const out: Fields = {};
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === 'string') out[key] = NAME_FIELDS.has(key) && isPerson(value) ? personName(v) : v;
    else if (key === 'participantesInfo' && isPlain(v))
      out[key] = Object.fromEntries(Object.entries(v).map(([id, p]) => [id, isPlain(p) ? fixName(p) : p]));
    else if (PERSON_FIELDS.has(key) && isPlain(v)) out[key] = fixName(v);
    else out[key] = walk(v);
  }
  return out;
}

/** A Firestore document with its people's names fixed. `path` tells the ones that are a person themselves. */
export function withPersonNames<T>(data: T, path = ''): T {
  const out = walk(data);
  return (/^(contacts|team)(\/|$)/.test(path) && isPlain(out) ? fixName(out) : out) as T;
}
