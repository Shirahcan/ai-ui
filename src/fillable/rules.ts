/**
 * What is asked, what is still missing and what is wrong with an answer: the browser's copy of ai-client's
 * `AnswerSheet`, so a person hears it as they type. The server's copy decides. Both run the SAME cases
 * (tests/fixtures/fillable-rules.json, the identical file in both packages), which is what stops them drifting.
 */
import type { Answer, Answers, Blank } from './types';

const empty = (value: Answer | undefined) => value === undefined || value === null || value === '';

/** The blank whose answer this one shows: itself, unless it repeats another. */
export function firstOf(blanks: Blank[], id: string): string {
  return blanks.find((b) => b.id === id)?.same_as ?? id;
}

export function isAsked(blanks: Blank[], answers: Answers, asked: string, seen: string[] = []): boolean {
  const id = firstOf(blanks, asked);
  const when = blanks.find((b) => b.id === id)?.show_when;
  if (!when) return true;
  if (seen.includes(id)) return false;
  return isAsked(blanks, answers, when.blank, [...seen, id]) && (answers[firstOf(blanks, when.blank)] ?? false) === when.is;
}

/** The other tick boxes a tick here must clear. */
export function rivals(blanks: Blank[], id: string): string[] {
  const blank = blanks.find((b) => b.id === id);
  if (!blank || blank.type !== 'checkbox' || !blank.group || blank.group_takes !== 'one') return [];
  return blanks.filter((b) => b.id !== id && b.group === blank.group && (b.role ?? null) === (blank.role ?? null)).map((b) => b.id);
}

/** What is wrong with a value, or null. Empty is never wrong here: `missing` says when it is not enough. */
export function fault(blank: Blank, value: Answer | undefined): string | null {
  if (empty(value)) return null;
  const label = `"${blank.label}"`;
  const text = typeof value === 'string' ? value : null;
  switch (blank.type) {
    case 'text': return text !== null && [...text].length <= 500 ? null : `${label} takes up to 500 characters.`;
    case 'long_text': return text !== null && [...text].length <= 10000 ? null : `${label} takes up to 10,000 characters.`;
    case 'date': return text !== null && isDate(text) ? null : `${label} takes a date.`;
    case 'number': return text !== null && text.length <= 30 && /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i.test(text) ? null : `${label} takes a number.`;
    case 'checkbox': return typeof value === 'boolean' ? null : `${label} is ticked or not.`;
    case 'choice': return text !== null && (blank.options ?? []).includes(text) ? null : `${label} takes one of its own answers.`;
    case 'signature':
    case 'initials': return isMark(value) ? null : `${label} takes a drawn or typed signature.`;
    case 'file': return typeof value === 'object' && value !== null && 'ref' in value && 'name' in value ? null : `${label} takes a file.`;
    case 'photo': return isPhoto(value) ? null : `${label} takes a picture.`;
  }
}

function isDate(text: string): boolean {
  const [, y, m, d] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text) ?? [];
  if (!y) return false;
  const at = new Date(Date.UTC(2000, Number(m) - 1, Number(d)));
  at.setUTCFullYear(Number(y), Number(m) - 1, Number(d));
  return at.getUTCMonth() === Number(m) - 1 && at.getUTCDate() === Number(d);
}

function isPhoto(value: Answer | undefined): boolean {
  if (typeof value !== 'object' || value === null || !('ref' in value) || !('sha256' in value)) return false;
  const c = value.crop;
  return /^[0-9a-f]{64}$/.test(value.sha256) && (!c || (c.length === 4 && c.every((v) => v >= 0 && v <= 1) && c[2] - c[0] >= 0.02 && c[3] - c[1] >= 0.02));
}

function isMark(value: Answer | undefined): boolean {
  if (typeof value !== 'object' || value === null) return false;
  if ('typed' in value) return value.typed.trim() !== '' && [...value.typed].length <= 120;
  return 'image' in value && value.image.length <= 1_000_000 && (value.image.startsWith('iVBOR') || value.image.startsWith('/9j/'));
}

/**
 * Everything this person still has to do, by blank, in words. Empty means they may finish.
 * `suggested` are answers an assistant put in that nobody has confirmed: they do not count yet.
 */
export function missing(blanks: Blank[], answers: Answers, role: string | null, suggested: string[] = []): Record<string, string> {
  const said: Record<string, string> = {};
  const counted: Answers = Object.fromEntries(Object.entries(answers).filter(([id]) => !suggested.includes(id)));
  const groups = new Map<string, { first: string; ticked: number; required: boolean; one: boolean; asks: string }>();
  for (const blank of blanks) {
    if ((blank.role ?? null) !== role || blank.same_as ||!isAsked(blanks, counted, blank.id)) continue;
    const value = counted[blank.id];
    if (suggested.includes(blank.id)) {
      said[blank.id] = `Check the suggestion for "${blank.label}".`;
    } else if (blank.type === 'checkbox' && blank.group) {
      const group = groups.get(blank.group) ?? { first: blank.id, ticked: 0, required: false, one: blank.group_takes === 'one', asks: blank.group_label || blank.group };
      group.ticked += value === true ? 1 : 0;
      group.required ||= blank.required ?? false;
      groups.set(blank.group, group);
    } else if (blank.required && (empty(value) || value === false)) {
      said[blank.id] = `${blank.type === 'checkbox' ? 'Tick' : blank.type === 'photo' ? 'Add' : 'Fill in'} "${blank.label}".`;
    }
  }
  groups.forEach((group) => {
    if (group.required && group.ticked === 0) said[group.first] = `Choose an answer for "${group.asks}".`;
    else if (group.one && group.ticked > 1) said[group.first] = `Choose only one answer for "${group.asks}".`;
  });
  return said;
}

/** The line a blank is met on: what stands on a line shares its foot, and a tall box (a photo, a long answer) is met where it starts. */
const lineOf = ({ rect: [, top, , foot] }: Blank) => Math.round((foot - top > 40 ? top + 16 : foot) / 6);

/** Page by page, line by line, left to right: how a reader meets them. */
export function readingOrder(blanks: Blank[]): Blank[] {
  return [...blanks].sort((a, b) => a.page - b.page || lineOf(a) - lineOf(b) || a.rect[0] - b.rect[0]);
}
