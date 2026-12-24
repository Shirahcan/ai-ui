import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { fault, firstOf, isAsked,missing, readingOrder, rivals } from './rules';
import type { Answer, Answers, Blank } from './types';

export type FillerApi = {
  /** Saves these answers, by blank id. Called as the person goes, a moment after they stop typing. */
  save: (changed: Answers) => Promise<unknown>;
  /** They have finished. Called only when everything is saved and nothing is missing. */
  finish: () => Promise<unknown>;
};

export type Saving = 'saved' | 'waiting' | 'saving' | 'failed';

const SETTLE_MS = 700;

/**
 * One person's part of a document: what to fill in next, saving as they go, and finishing. It draws nothing.
 *
 * Every other person's answers are shown but never changed here. `role` null is the sender filling in their own part.
 * ⚠ A failed save loses nothing: the answers stay, `saving` says `failed`, and the next change or `retry()` sends them
 * again. `finish()` always sends what is left first, so nobody signs a document that is missing their last words.
 */
export function useFiller({ blanks, role, answers: start, suggested: unconfirmed = [], api, onError }: {
  blanks: Blank[];
  role: string | null;
  answers: Answers;
  /** Blanks an assistant filled in that this person has not confirmed. */
  suggested?: string[];
  api: FillerApi;
  onError: (error: unknown) => void;
}) {
  const [answers, setAnswers] = useState<Answers>(start);
  const [suggested, setSuggested] = useState<string[]>(unconfirmed);
  const [current, setCurrent] = useState<string | null>(null);
  const [saving, setSaving] = useState<Saving>('saved');
  const [finishing, setFinishing] = useState(false);
  /** Once they have tried to finish, what is missing is shown everywhere; before that only what they left wrong. */
  const [tried, setTried] = useState(false);
  const [left, setLeft] = useState<string[]>([]);

  const unsaved = useRef<Answers>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flight = useRef<Promise<boolean> | null>(null);
  const latest = useRef({ api, onError });
  useEffect(() => { latest.current = { api, onError }; });

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (flight.current && !(await flight.current)) return false;
    const sending = unsaved.current;
    if (Object.keys(sending).length === 0) return true;
    unsaved.current = {};
    setSaving('saving');
    flight.current = latest.current.api.save(sending).then(
      () => { setSaving(Object.keys(unsaved.current).length > 0 ? 'waiting' : 'saved'); return true; },
      (e) => {
        unsaved.current = { ...sending, ...unsaved.current };  // anything typed since then wins
        setSaving('failed');
        latest.current.onError(e);
        return false;
      },
    ).finally(() => { flight.current = null; });
    return (await flight.current) ? flush() : false;
  }, []);

  // Leaving the page: what was typed in the last moment still goes.
  useEffect(() => () => { void flush(); }, [flush]);

  // A repeat is not asked again: it shows the first one's answer, and typing in it answers the first one.
  const mine = readingOrder(blanks).filter((b) => (b.role ?? null) === role && !b.same_as);
  const answerOf = (id: string) => answers[firstOf(blanks, id)];
  const asked = mine.filter((b) => isAsked(blanks, answers, b.id));
  const todo = missing(blanks, answers, role, suggested);
  const wrong = Object.fromEntries(asked.flatMap((b) => {
    const said = fault(b, answers[b.id]);
    return said ? [[b.id, said]] : [];
  }));

  const set = (at: string, value: Answer) => {
    const id = firstOf(blanks, at);
    const blank = mine.find((b) => b.id === id);
    if (!blank || finishing) return;
    const changed: Answers = { [id]: value };
    if (value === true) rivals(blanks, id).forEach((other) => { changed[other] = false; });
    setAnswers((a) => ({ ...a, ...changed }));
    setSuggested((s) => s.filter((other) => !(other in changed)));
    if (fault(blank, value)) {
      // Half a date is not sent: the server would refuse it and everything saved with it.
      delete unsaved.current[id];
      return;
    }
    unsaved.current = { ...unsaved.current, ...changed };
    setSaving('waiting');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SETTLE_MS);
  };

  const go = (step: 1 | -1) => {
    const i = asked.findIndex((b) => b.id === current);
    const next = asked[i === -1 ? (step === 1 ? 0 : asked.length - 1) : Math.min(Math.max(i + step, 0), asked.length - 1)];
    if (next) setCurrent(next.id);
    return next?.id ?? null;
  };

  /** To the next one that still needs something, going round to the start; null when nothing does. */
  const goToMissing = () => {
    const open = (b: Blank) => b.id in todo || b.id in wrong;
    const i = asked.findIndex((b) => b.id === current);
    const next = [...asked.slice(i + 1), ...asked.slice(0, i + 1)].find(open);
    if (next) setCurrent(next.id);
    return next?.id ?? null;
  };

  const finish = async (): Promise<boolean> => {
    setTried(true);
    if (finishing) return false;
    if (Object.keys(todo).length + Object.keys(wrong).length > 0) {
      const first = asked.find((b) => b.id in todo || b.id in wrong);
      if (first) setCurrent(first.id);
      return false;
    }
    setFinishing(true);
    try {
      if (!(await flush())) return false;  // onError has already said why
      await latest.current.api.finish();
      return true;
    } catch (e) {
      latest.current.onError(e);
      return false;
    } finally {
      setFinishing(false);
    }
  };

  const problem = (at: string) => {
    const id = firstOf(blanks, at);
    return (tried || left.includes(id) ? wrong[id] : undefined) ?? (tried ? todo[id] : undefined) ?? null;
  };

  const common = (blank: Blank) => ({
    'aria-label': blank.label,
    'aria-required': blank.required ?? false,
    'aria-invalid': problem(blank.id) !== null,
    disabled: finishing,
    onFocus: () => setCurrent(firstOf(blanks, blank.id)),
    onBlur: () => {
      const id = firstOf(blanks, blank.id);
      setLeft((l) => (l.includes(id) ? l : [...l, id]));
      void flush();
    },
  });

  const answered = asked.filter((b) => !(b.id in todo) && !(b.id in wrong)).length;

  return {
    answers,
    /** What a blank shows, a repeat included. Draw every blank on the page with this. */
    answerOf,
    set,
    /** Their own blanks that are asked, in reading order; one shown only after an answer appears once it applies. */
    asked,
    isSuggested: (id: string) => suggested.includes(id),
    /** Yes, the suggestion is right. */
    confirm: (id: string) => set(id, answers[id] ?? null),
    current,
    setCurrent,
    next: () => go(1),
    previous: () => go(-1),
    goToMissing,
    missing: todo,
    wrong,
    /** What to say beside a blank now, or null. Nothing is marked wrong before the person has been there. */
    problem,
    progress: { answered, total: asked.length },
    ready: Object.keys(todo).length + Object.keys(wrong).length === 0,
    saving,
    retry: () => void flush(),
    finish,
    finishing,
    /** For an input, textarea or select. A signature uses `set` with what useSignaturePad gives. */
    inputProps: (blank: Blank) => ({
      ...common(blank),
      value: typeof answerOf(blank.id) === 'string' ? (answerOf(blank.id) as string) : '',
      onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(blank.id, e.target.value === '' ? null : e.target.value),
    }),
    tickProps: (blank: Blank) => ({
      ...common(blank),
      type: 'checkbox' as const,
      checked: answers[blank.id] === true,
      onChange: (e: ChangeEvent<HTMLInputElement>) => set(blank.id, e.target.checked),
    }),
  };
}

export type Filler = ReturnType<typeof useFiller>;
