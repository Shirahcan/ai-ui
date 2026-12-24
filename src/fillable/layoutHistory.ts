/** A layout with undo. A whole drag is one step back, not one per pixel. No React, so it is tested as plain values. */
import type { Blank, FillableLayout, FillableRole, Proposal } from './types';

export type History = {
  now: FillableLayout;
  past: FillableLayout[];
  future: FillableLayout[];
  /** The layout as it was when the drag under way began. */
  held: FillableLayout | null;
};

export type Change =
  | { do: 'add'; blank: Blank }
  | { do: 'set'; ids: string[]; with: Partial<Omit<Blank, 'id'>> }
  | { do: 'remove'; ids: string[] }
  | { do: 'roles'; roles: FillableRole[] }
  | { do: 'accept'; proposals: Proposal[]; people: FillableRole[] }
  | { do: 'hold' }
  | { do: 'drop' }
  | { do: 'undo' }
  | { do: 'redo' }
  | { do: 'load'; layout: FillableLayout };

const DEPTH = 100;

export const begin = (layout: FillableLayout): History => ({ now: layout, past: [], future: [], held: null });

export function change(h: History, c: Change): History {
  switch (c.do) {
    case 'load': return begin(c.layout);
    case 'hold': return h.held ? h : { ...h, held: h.now };
    case 'drop': return h.held === null ? h : h.held === h.now ? { ...h, held: null }
      : { now: h.now, past: [...h.past, h.held].slice(-DEPTH), future: [], held: null };
    case 'undo': {
      const last = h.past[h.past.length - 1];
      return !last || h.held ? h : { now: last, past: h.past.slice(0, -1), future: [h.now, ...h.future], held: null };
    }
    case 'redo': {
      const [next, ...rest] = h.future;
      return !next || h.held ? h : { now: next, past: [...h.past, h.now], future: rest, held: null };
    }
    default: {
      const now = applied(h.now, c);
      if (now === h.now) return h;
      return h.held ? { ...h, now } : { now, past: [...h.past, h.now].slice(-DEPTH), future: [], held: null };
    }
  }
}

function applied(layout: FillableLayout, c: Extract<Change, { do: 'add' | 'set' | 'remove' | 'roles' | 'accept' }>): FillableLayout {
  switch (c.do) {
    case 'accept': {
      const became = new Map<string, string>();
      return c.proposals.reduce((now, p) => accepted(now, p, c.people, became), layout);
    }
    case 'add': return { ...layout, blanks: [...layout.blanks, c.blank] };
    case 'set': return !layout.blanks.some((b) => c.ids.includes(b.id)) ? layout
      : { ...layout, blanks: layout.blanks.map((b) => {
        if (c.ids.includes(b.id)) {
          // A repeat given to somebody else, or made another kind of answer, is a question of its own from now on.
          const own = b.same_as && !('same_as' in c.with) && !c.ids.includes(b.same_as) && ('role' in c.with || 'type' in c.with);
          return { ...b, ...c.with, ...(own ? { same_as: null } : {}) };
        }
        return b.same_as && c.ids.includes(b.same_as) ? followed(b, c.with) : b;
      }) };
    case 'remove': {
      if (!layout.blanks.some((b) => c.ids.includes(b.id))) return layout;
      const left = layout.blanks.filter((b) => !c.ids.includes(b.id));
      // The first repeat of a removed blank is asked in its place, and the others repeat that one.
      const next = (id: string) => left.find((b) => b.same_as === id)?.id ?? null;
      // A blank that depended on a removed one is asked always, rather than never again.
      return { ...layout, blanks: left.map((b) => {
        const to = b.same_as && c.ids.includes(b.same_as) ? next(b.same_as) : undefined;
        const alone = b.show_when && c.ids.includes(b.show_when.blank);
        return to === undefined && !alone ? b : { ...b, ...(to === undefined ? {} : { same_as: to === b.id ? null : to }), ...(alone ? { show_when: null } : {}) };
      }) };
    }
    case 'roles': {
      // A person taken off the list leaves their blanks behind, unassigned, for somebody else to be given.
      const keys = c.roles.map((r) => r.key);
      return { ...layout, roles: c.roles, blanks: layout.blanks.map((b) => (b.role && !keys.includes(b.role) ? { ...b, role: null } : b)) };
    }
  }
}

/** A repeat keeps its place and its name; who answers and whether they must are the first one's. */
const followed = (repeat: Blank, more: Partial<Blank>): Blank => {
  if (more.type && more.type !== repeat.type) return { ...repeat, same_as: null };
  return { ...repeat, ...('role' in more ? { role: more.role } : {}), ...('required' in more ? { required: more.required } : {}) };
};

/**
 * One suggestion taken, with the person it needs. One about a blank that has gone since changes nothing. `became`: the id
 * each new blank was given, by the id it was suggested under, so suggestions that repeat one another still do.
 */
function accepted(layout: FillableLayout, p: Proposal, people: FillableRole[], became: Map<string, string>): FillableLayout {
  if (p.do !== 'add' && !layout.blanks.some((b) => b.id === p.id)) return layout;
  if (p.do === 'remove') return applied(layout, { do: 'remove', ids: [p.id] });
  const role = p.do === 'add' ? p.blank.role : p.with.role;
  const known = !role || layout.roles.some((r) => r.key === role);
  const person = people.find((r) => r.key === role);
  const now = known || !person ? layout : { ...layout, roles: [...layout.roles, person] };
  // Somebody neither side knows: the blank is left for the person checking to give out.
  const nobody = known || person ? {} : { role: null };
  if (p.do === 'change') return applied(now, { do: 'set', ids: [p.id], with: { ...p.with, ...nobody } });
  const id = freshId(now.blanks);
  const said = p.blank.same_as;
  const first = said ? now.blanks.find((b) => b.id === (became.get(said) ?? said)) : undefined;
  became.set(p.blank.id, id);
  // The one it repeats was not taken: this one is asked instead, and the others repeat it.
  if (said && !first) became.set(said, id);
  return applied(now, { do: 'add', blank: { ...p.blank, ...nobody, id, ...(first ? { same_as: first.id, role: first.role } : said ? { same_as: null } : {}) } });
}

export function freshId(blanks: Blank[]): string {
  const taken = new Set(blanks.map((b) => b.id));
  let n = blanks.length + 1;
  while (taken.has(`p${n}`)) n += 1;
  return `p${n}`;
}
