import { useCallback, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Note, Pill, Spinner, TextButton } from '../parts';
import { saveFile } from '../saveFile';
import { DocumentLocaleContext, type DocumentLocale } from '../words';
import type { GetTranslatedApi, GetTranslatedState, TranslationPackFile, TranslationPackShown, TranslationRuleShown } from './api';
import { Barred, Choice, Field, LongBox, NeededLine, RuleSource, TextBox } from './bits';
import { useTranslationPackWords } from './words';

/** What a button is about to write to the translator (1.232): the values its request will carry. */
export type TranslatorEmail =
  | ({ what: 'ask' } & Parameters<GetTranslatedApi['ask']>[0])
  | { what: 'remind' }
  | { what: 'again'; note: string }
  | { what: 'cancel' };

export interface GetTranslatedProps {
  /** ⚠ Memoise it: a new one asks again. */
  api: GetTranslatedApi;
  /** Shows a file on the product's own viewer; left out, "Open it" is not offered and it can only be saved. */
  onOpen?: (file: Blob, name: string) => void;
  /** Shown when no rule is set: where an admin sets it. */
  setUp?: ReactNode;
  /** Drawn above each button that writes to the translator: who gets it, and the email to read first. With it, a reminder
   *  is a second press. ⚠ Called on every render with what is typed so far: return an element, call no hooks in it. */
  beforeSending?: (email: TranslatorEmail) => ReactNode;
  /** After any change, with where it stands now. */
  onChanged?: (state: GetTranslatedState) => void;
  /** Every failure, for the product's own log or assistant. The screen has already said it. */
  onError?: (error: unknown) => void;
  locale?: DocumentLocale;
}

const POLL_MS = 5000;
const nothing = () => {};
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * One document, translated by a person outside the application (1.214.0): who, where it stands, what came back, accept it.
 * Pairs with ai-client's `TranslationPackAnswers`, which decides who may do what. The rule shown is the product's own.
 */
export function GetTranslated({ locale, ...props }: GetTranslatedProps) {
  const around = useContext(DocumentLocaleContext);
  return <DocumentLocaleContext.Provider value={locale ?? around}><Panel {...props} /></DocumentLocaleContext.Provider>;
}

function Panel({ api, onOpen, setUp, beforeSending, onChanged = nothing, onError = nothing }: Omit<GetTranslatedProps, 'locale'>) {
  const { words } = useTranslationPackWords();
  const [known, setKnown] = useState<{ of: GetTranslatedApi; state: GetTranslatedState | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const load = useCallback(() => api.state().then(
    (state) => setKnown({ of: api, state }),
    (e) => { setKnown((k) => (k?.of === api && k.state ? k : { of: api, state: null })); onError(e); },
  ), [api, onError]);
  useEffect(() => { void load(); }, [load]);

  const state = known?.of === api ? known.state : null;
  const moving = state?.pack?.status === 'preparing' || state?.pack?.status === 'joining';
  useEffect(() => {
    if (!moving) return;
    const again = setInterval(() => { if (document.visibilityState !== 'hidden') void load(); }, POLL_MS);
    return () => clearInterval(again);
  }, [moving, load]);

  const act = async (what: string, run: () => Promise<GetTranslatedState>) => {
    setBusy(what);
    setWrong(null);
    try {
      const now = await run();
      setKnown({ of: api, state: now });
      onChanged(now);
      return true;
    } catch (e) {
      setWrong(said(e));
      onError(e);
      return false;
    } finally {
      setBusy(null);
    }
  };
  const take = async (which: TranslationPackFile, open: boolean) => {
    const name = state?.pack?.files[which] ?? which;
    setBusy(`${open ? 'open' : 'save'}:${which}`);
    setWrong(null);
    try {
      const file = await api.file(which);
      if (open && onOpen) onOpen(file, name); else saveFile(file, name);
    } catch (e) {
      setWrong(said(e));
      onError(e);
    } finally {
      setBusy(null);
    }
  };

  if (known === null || known.of !== api) return <p role="status" aria-busy="true" className="flex items-center gap-2 py-4 text-sm text-slate-600"><Spinner />{words.opening}</p>;
  if (state === null) return <Note tone="bad" role="alert"><p>{words.failed}</p><TextButton onClick={() => void load()}>{words.tryAgain}</TextButton></Note>;

  const { pack, rule, may_ask: may } = state;
  const ended = pack === null || ['accepted', 'cancelled', 'declined'].includes(pack.status);
  return (
    <div className="space-y-4">
      {pack && <Standing pack={pack} rule={rule} may={may} busy={busy} canOpen={onOpen !== undefined} act={act} api={api} take={take} before={beforeSending} />}
      {wrong && <Note tone="bad" role="alert">{wrong}</Note>}
      {ended && may && rule === null && <Note tone="warn"><p>{words.noRule}</p>{setUp}</Note>}
      {ended && may && rule && (pack === null || asking
        ? <Ask rule={rule} before={beforeSending} busy={busy === 'ask'} onCancel={pack ? () => setAsking(false) : undefined}
          onAsk={async (asked) => { if (await act('ask', () => api.ask(asked))) setAsking(false); }} />
        : <Pill onClick={() => { setWrong(null); setAsking(true); }}>{words.another}</Pill>)}
    </div>
  );
}

function Ask({ rule, before, busy, onAsk, onCancel }: { rule: NonNullable<GetTranslatedState['rule']>; before?: GetTranslatedProps['beforeSending']; busy: boolean; onAsk: (asked: Parameters<GetTranslatedApi['ask']>[0]) => Promise<void>; onCancel?: () => void }) {
  const { words } = useTranslationPackWords();
  const [asked, setAsked] = useState({ name: '', email: '', to: rule.languages[0]?.code ?? '', message: '', not_barred: false });
  const set = (with_: Partial<typeof asked>) => setAsked((a) => ({ ...a, ...with_ }));
  const send = (e: FormEvent) => { e.preventDefault(); void onAsk(asked); };
  const affidavit = rule.affidavit.not_certified === 'required';
  return (
    <form onSubmit={send} className="space-y-4">
      <div className="space-y-2 text-sm text-slate-700">
        <p>{words.about(rule.authority)}</p>
        <p className="font-medium text-slate-900">{words.notOurs}</p>
        <NeededLine />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={words.theirName} needed>{(f) => <TextBox {...f} required maxLength={150} autoComplete="off" value={asked.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
        <Field label={words.theirEmail} needed>{(f) => <TextBox {...f} required type="email" maxLength={200} autoComplete="off" value={asked.email} onChange={(e) => set({ email: e.target.value })} />}</Field>
      </div>
      {rule.languages.length > 1 && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-slate-800">{words.into}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {rule.languages.map((l) => <Choice key={l.code} type="radio" name="into" checked={asked.to === l.code} onChange={() => set({ to: l.code })}>{l.name}</Choice>)}
          </div>
        </fieldset>
      )}
      <Field label={words.aMessage}>{(f) => <LongBox {...f} rows={2} maxLength={2000} value={asked.message} onChange={(e) => set({ message: e.target.value })} />}</Field>
      <div className="space-y-2">
        <p className="text-sm font-medium text-slate-800">{words.areNot}</p>
        <Barred rule={rule} />
        <Choice type="checkbox" required checked={asked.not_barred} onChange={(e) => set({ not_barred: e.target.checked })}>{words.confirmNot}</Choice>
      </div>
      <Note><p><span className="font-medium">{words.prefer}</span> {rule.certified_means}</p>{affidavit && <p className="mt-2"><span className="font-medium">{words.otherwise}</span> {rule.affidavit_means}</p>}<div className="mt-2"><RuleSource rule={rule} /></div></Note>
      {before?.({ what: 'ask', ...asked })}
      <div className="flex flex-wrap items-center gap-3">
        <Pill type="submit" filled busy={busy}>{words.send}</Pill>
        {onCancel && <TextButton onClick={onCancel}>{words.cancel}</TextButton>}
      </div>
    </form>
  );
}

function Standing({ pack, rule, may, busy, canOpen, act, api, take, before }: {
  pack: TranslationPackShown;
  rule: TranslationRuleShown | null;
  may: boolean;
  busy: string | null;
  canOpen: boolean;
  act: (what: string, run: () => Promise<GetTranslatedState>) => Promise<boolean>;
  api: GetTranslatedApi;
  take: (which: TranslationPackFile, open: boolean) => Promise<void>;
  before?: GetTranslatedProps['beforeSending'];
}) {
  const { words, day } = useTranslationPackWords();
  const [asks, setAsks] = useState<'stop' | 'again' | 'remind' | null>(null);
  const [note, setNote] = useState('');
  const [reminded, setReminded] = useState(false);
  const [now] = useState(() => Date.now());
  const last = (what: string) => pack.events.filter((e) => e.what === what).at(-1);
  const file = (which: TranslationPackFile) => pack.files[which] && (
    <li key={which} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5">
      <span className="min-w-0 text-sm text-slate-800">{words.files[which]}</span>
      <span className="flex gap-3">
        {canOpen && <TextButton disabled={busy !== null} aria-label={`${words.open}: ${words.files[which]}`} onClick={() => void take(which, true)}>{words.open}</TextButton>}
        <TextButton disabled={busy !== null} aria-label={`${words.save}: ${words.files[which]}`} onClick={() => void take(which, false)}>{words.save}</TextButton>
      </span>
    </li>
  );
  const stop = may && (asks === 'stop' ? (
    <Note tone="warn">
      <p>{words.sureStop(pack.translator)}</p>
      {before && <div className="mt-2">{before({ what: 'cancel' })}</div>}
      <div className="mt-2 flex flex-wrap gap-3">
        <Pill busy={busy === 'cancel'} onClick={() => void act('cancel', api.cancel)}>{words.yesStop}</Pill>
        <TextButton onClick={() => setAsks(null)}>{words.keep}</TextButton>
      </div>
    </Note>
  ) : <TextButton onClick={() => setAsks('stop')}>{words.stop}</TextButton>);

  if (pack.status === 'preparing' || pack.status === 'joining') {
    return <div className="space-y-2"><p role="status" className="flex items-start gap-2 text-sm text-slate-700"><Spinner /><span>{pack.status === 'preparing' ? words.preparing(pack.translator) : words.joining(pack.translator)}</span></p>{pack.status === 'preparing' && stop}</div>;
  }
  if (pack.status === 'waiting') {
    const opened = last('opened');
    const out = pack.expires_at !== null && new Date(pack.expires_at).getTime() < now;
    return (
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">{words.withThem(pack.translator)}</h3>
        <div className="space-y-1 text-sm text-slate-700">
          <p>{words.sentTo(pack.email, day(last('sent')?.at ?? null))} {opened ? words.opened(day(opened.at)) : words.notOpened}</p>
          <p className={out ? 'font-medium text-amber-800' : undefined}>{out ? words.ranOut(day(pack.expires_at)) : words.until(day(pack.expires_at))}</p>
        </div>
        {may && asks === 'remind' && before?.({ what: 'remind' })}
        {may && <div className="flex flex-wrap items-center gap-3">
          <Pill filled={asks === 'remind'} busy={busy === 'remind'} disabled={reminded}
            onClick={async () => {
              if (before && asks !== 'remind') return setAsks('remind');
              if (await act('remind', api.remind)) { setReminded(true); setAsks(null); }
            }}>{reminded ? words.reminded : words.remind}</Pill>
          {asks === 'remind' ? <TextButton onClick={() => setAsks(null)}>{words.back}</TextButton> : asks !== 'stop' && stop}
        </div>}
        {asks === 'stop' && stop}
      </section>
    );
  }
  if (pack.status === 'returned') {
    const certified = pack.standing !== 'not_certified';
    const facts: [string, string | null][] = [
      [words.they, pack.standing && words.standing[pack.standing](rule?.country ?? '')], [words.association, pack.association],
      [words.number, pack.member_number], [words.reach, pack.contact], [words.signed, day(pack.signed_at)],
    ];
    return (
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-slate-900">{words.returned(pack.translator)}</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {facts.filter(([, is]) => is).map(([what, is]) => <div key={what} className="contents"><dt className="text-slate-600">{what}</dt><dd className="min-w-0 break-words text-slate-900">{is}</dd></div>)}
        </dl>
        <ul className="divide-y divide-slate-100">{(['result', 'translation', 'affidavit'] as const).map(file)}</ul>
        {may && (
          <>
            <Note><p className="font-medium">{words.check}</p><ul className="mt-1 list-disc pl-5">{words.checks(certified, pack.files.affidavit !== undefined, pack.member_number).map((c) => <li key={c}>{c}</li>)}</ul></Note>
            {asks === 'again' ? (
              <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void act('again', () => api.again(note)).then((ok) => { if (ok) { setAsks(null); setNote(''); } }); }}>
                <Field label={words.whatChange} needed>{(f) => <LongBox {...f} required maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
                {before?.({ what: 'again', note })}
                <div className="flex flex-wrap gap-3"><Pill type="submit" filled busy={busy === 'again'}>{words.sendAgain}</Pill><TextButton onClick={() => setAsks(null)}>{words.back}</TextButton></div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Pill filled busy={busy === 'accept'} onClick={() => void act('accept', api.accept)}>{words.accept}</Pill>
                <Pill onClick={() => setAsks('again')}>{words.again}</Pill>
              </div>
            )}
          </>
        )}
      </section>
    );
  }
  if (pack.status === 'accepted') {
    return <section className="space-y-2"><Note role="status">{words.accepted(pack.translator, day(last('accepted')?.at ?? null))}</Note><ul className="divide-y divide-slate-100">{(['result', 'translation', 'affidavit'] as const).map(file)}</ul></section>;
  }
  const reason = last('declined')?.reason;
  return <Note role="status"><p>{pack.status === 'declined' ? words.declined(pack.translator) : words.cancelled}</p>{reason && <p className="mt-1">{reason}</p>}</Note>;
}
