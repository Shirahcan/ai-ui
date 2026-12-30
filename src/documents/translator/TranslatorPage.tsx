import { useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { aiVar } from '../../theme';
import { Note, Pill, Spinner, TextButton } from '../parts';
import { saveFile } from '../saveFile';
import { DocumentLocaleContext, type DocumentLocale } from '../words';
import { TranslatorRefused, type TranslatorApi, type TranslatorFile, type TranslatorStanding, type TranslatorState } from './api';
import { Barred, Choice, Field, LongBox, Needed, NeededLine, RuleSource, TextBox } from './bits';
import { SignStep } from './SignStep';
import { useTranslationPackWords } from './words';

export interface TranslatorPageProps {
  /** `translatorApi(url)`. ⚠ Memoise it: a new one asks again. */
  api: TranslatorApi;
  /** Every failure, for the product's own log. The screen has already said it. */
  onError?: (error: unknown) => void;
  locale?: DocumentLocale;
}

export type Work = Extract<TranslatorState, { open: true }>;
export type Act = (what: string, run: () => Promise<TranslatorState>) => Promise<boolean>;

const nothing = () => {};
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * What a translator opens from their email (1.214.0), with no account: a code, the document and our draft, who they are,
 * their translation, their signed declaration. One decision a step, and everything they did is kept if they leave.
 */
export function TranslatorPage({ locale, ...props }: TranslatorPageProps) {
  const around = useContext(DocumentLocaleContext);
  return <DocumentLocaleContext.Provider value={locale ?? around}><Page {...props} /></DocumentLocaleContext.Provider>;
}

function Page({ api, onError = nothing }: Omit<TranslatorPageProps, 'locale'>) {
  const { words } = useTranslationPackWords();
  const [known, setKnown] = useState<{ of: TranslatorApi; state: TranslatorState | null; why?: string; over?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const top = useRef<HTMLHeadingElement>(null);

  const load = useCallback(() => api.state().then(
    (state) => { setKnown({ of: api, state }); },
    // 404 and 410 will say the same tomorrow; trying again is only offered for the rest.
    (e) => { setKnown({ of: api, state: null, why: said(e), over: e instanceof TranslatorRefused && (e.status === 404 || e.status === 410) }); onError(e); },
  ), [api, onError]);
  useEffect(() => { void load(); }, [load]);

  const act: Act = async (what, run) => {
    setBusy(what);
    setWrong(null);
    try {
      setKnown({ of: api, state: await run() });
      return true;
    } catch (e) {
      setWrong(said(e));
      onError(e);
      if (e instanceof TranslatorRefused && e.status === 401) void load(); // the code ran out while they worked
      return false;
    } finally {
      setBusy(null);
    }
  };
  const take = async (which: TranslatorFile, name: string) => {
    setBusy(`file:${which}`);
    setWrong(null);
    try { saveFile(await api.file(which), name); } catch (e) { setWrong(said(e)); onError(e); } finally { setBusy(null); }
  };
  const go = (step: number) => { setAt(step); setWrong(null); requestAnimationFrame(() => top.current?.focus()); };

  if (known === null || known.of !== api) return <p role="status" aria-busy="true" className="flex items-center gap-2 py-8 text-sm text-slate-600"><Spinner />{words.opening}</p>;
  const { state } = known;
  if (state === null) return <Note tone={known.over ? 'plain' : 'bad'} role="alert"><p>{known.why}</p>{!known.over && <TextButton onClick={() => void load()}>{words.tryAgain}</TextButton>}</Note>;
  if (!state.open) return <Door state={state} api={api} onIn={load} onError={onError} />;

  const over: Partial<Record<Work['status'], [string, string]>> = {
    joining: [words.thanks, words.thanksMore(state.asked_by)], returned: [words.thanks, words.thanksMore(state.asked_by)],
    accepted: [words.thanks, words.allDone(state.asked_by)], declined: [state.title, words.saidNo(state.asked_by)],
  };
  const end = over[state.status];
  if (end) return <section role="status" className="space-y-2"><h1 className="text-xl font-semibold text-slate-900">{end[0]}</h1><p className="text-sm text-slate-700">{end[1]}</p></section>;

  // Where they left off: past what is done, never past what is not.
  const reached = state.standing === null ? 1 : state.files.translation && !(state.needs_affidavit && !state.files.affidavit) ? 3 : 2;
  const fresh = state.standing === null && state.note === null;
  const step = Math.min(at ?? (fresh ? 0 : state.note ? 0 : reached), reached);
  return (
    <section className="space-y-5">
      <header className="space-y-2">
        <h1 className="break-words text-xl font-semibold text-slate-900">{state.title}</h1>
        <p className="text-sm text-slate-600">{words.translate(state.from, state.to)}</p>
        <ol className="flex gap-1.5" aria-label={words.stepOf(step + 1, 4)}>
          {words.steps.map((name, i) => (
            <li key={name} aria-current={i === step ? 'step' : undefined} className="h-1.5 flex-1 rounded-full" style={{ background: i <= step ? aiVar('--ai-accent') : aiVar('--ai-border') }}><span className="sr-only">{name}</span></li>
          ))}
        </ol>
        <p className="text-xs font-medium text-slate-600">{words.stepOf(step + 1, 4)}</p>
      </header>
      <h2 ref={top} tabIndex={-1} className="text-lg font-semibold text-slate-900 outline-none">{words.steps[step]}</h2>
      {step === 0 && <TheDocument state={state} busy={busy} take={take} act={act} api={api} onGo={() => go(1)} />}
      {step === 1 && <AboutYou key={state.standing ?? ''} state={state} busy={busy} onBack={() => go(0)} onSay={async (standing, free) => { if (await act('standing', () => api.standing(standing, free)) && free) go(2); }} />}
      {step === 2 && <Files state={state} busy={busy} act={act} api={api} onBack={() => go(1)} onGo={() => go(3)} />}
      {step === 3 && <SignStep state={state} busy={busy} act={act} api={api} onBack={() => go(2)} />}
      {wrong && <Note tone="bad" role="alert">{wrong}</Note>}
    </section>
  );
}

function Door({ state, api, onIn, onError }: { state: Extract<TranslatorState, { open: false }>; api: TranslatorApi; onIn: () => Promise<void>; onError: (e: unknown) => void }) {
  const { words } = useTranslationPackWords();
  const [sent, setSent] = useState<{ sent_to: string; minutes: number } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setWrong(null);
    try { await what(); } catch (e) { setWrong(said(e)); onError(e); } finally { setBusy(false); }
  };
  const send = () => run(async () => { setSent(await api.sendCode()); setCode(''); });
  const enter = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api.enter(code.trim()); await onIn(); }); };
  return (
    <section className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">{words.asks(state.asked_by)}</h1>
      <p role={sent ? 'status' : undefined} className="text-sm text-slate-700">{sent ? words.codeSent(sent.sent_to, sent.minutes) : words.codeFirst(state.sent_to)}</p>
      {sent ? (
        <form onSubmit={enter} className="space-y-4">
          <Field label={words.code} needed>{(f) => <TextBox {...f} required inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
          <div className="flex flex-wrap items-center gap-3"><Pill type="submit" filled busy={busy}>{words.enter}</Pill><TextButton disabled={busy} onClick={() => void send()}>{words.newCode}</TextButton></div>
        </form>
      ) : <Pill filled busy={busy} onClick={() => void send()}>{words.sendCode}</Pill>}
      {wrong && <Note tone="bad" role="alert">{wrong}</Note>}
    </section>
  );
}

function Quote({ title, tone, children }: { title: string; tone?: 'warn'; children: ReactNode }) {
  return <Note tone={tone ?? 'plain'}><p className="font-medium">{title}</p><p className="mt-1 whitespace-pre-line break-words">{children}</p></Note>;
}

function TheDocument({ state, busy, take, act, api, onGo }: { state: Work; busy: string | null; take: (which: TranslatorFile, name: string) => Promise<void>; act: Act; api: TranslatorApi; onGo: () => void }) {
  const { words } = useTranslationPackWords();
  const [no, setNo] = useState(false);
  const [why, setWhy] = useState('');
  const { original, draft } = state.files;
  return (
    <div className="space-y-4">
      {state.note && <Quote tone="warn" title={words.changeAsked(state.asked_by)}>{state.note}</Quote>}
      {state.message && <Quote title={words.theySay(state.asked_by)}>{state.message}</Quote>}
      <div className="flex flex-wrap gap-3">
        {original && <Pill busy={busy === 'file:original'} onClick={() => void take('original', original)}>{words.getOriginal}</Pill>}
        {draft && <Pill busy={busy === 'file:draft'} onClick={() => void take('draft', draft)}>{words.getDraft}</Pill>}
      </div>
      {draft && <p className="text-sm text-slate-700">{words.draftIs}</p>}
      {state.rule.notes.length > 0 && <Note><p className="font-medium">{words.know}</p><ul className="mt-1 list-disc space-y-1 pl-5">{state.rule.notes.map((n) => <li key={n}>{n}</li>)}</ul></Note>}
      <RuleSource rule={state.rule} />
      <p className="text-sm text-slate-600">{words.workOffline}</p>
      {no ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void act('decline', () => api.decline(why)); }}>
          <Field label={words.why}>{(f) => <LongBox {...f} rows={2} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} />}</Field>
          <div className="flex flex-wrap gap-3"><Pill type="submit" filled busy={busy === 'decline'}>{words.tellThem}</Pill><TextButton onClick={() => setNo(false)}>{words.back}</TextButton></div>
        </form>
      ) : <div className="flex flex-wrap items-center gap-3"><Pill filled onClick={onGo}>{words.goOn}</Pill><TextButton onClick={() => setNo(true)}>{words.cannot}</TextButton></div>}
    </div>
  );
}

function AboutYou({ state, busy, onBack, onSay }: { state: Work; busy: string | null; onBack: () => void; onSay: (standing: TranslatorStanding, independent: boolean) => Promise<void> }) {
  const { words } = useTranslationPackWords();
  const [free, setFree] = useState<boolean | null>(state.standing === null ? null : true);
  const [is, setIs] = useState<TranslatorStanding | null>(state.standing);
  const ready = free === false || (free === true && is !== null);
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (ready) void onSay(is ?? state.accepted[0] ?? 'not_certified', free === true); }}>
      <NeededLine />
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium text-slate-800">{words.areYou}<Needed /></legend>
        <Barred rule={state.rule} />
        <div className="grid gap-2 sm:grid-cols-2">
          <Choice type="radio" name="free" checked={free === true} onChange={() => setFree(true)}>{words.no}</Choice>
          <Choice type="radio" name="free" checked={free === false} onChange={() => setFree(false)}>{words.yes}</Choice>
        </div>
      </fieldset>
      {free === false && <Note tone="warn" role="status">{words.yesEnds(state.asked_by, state.rule.authority)}</Note>}
      {free === true && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-slate-800">{words.whatAre}<Needed /></legend>
          {state.accepted.map((s) => (
            <Choice key={s} type="radio" name="standing" checked={is === s} onChange={() => setIs(s)}>
              {words.standing[s](state.rule.country)}
              {is === s && state.rule.affidavit[s] === 'required' && <span className="block text-xs text-slate-600">{words.youNeedAffidavit}</span>}
            </Choice>
          ))}
          <p className="text-xs text-slate-600"><span className="font-medium">{words.certifiedMeans}</span> {state.rule.certified_means}</p>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-3"><Pill type="submit" filled disabled={!ready} busy={busy === 'standing'}>{words.goOn}</Pill><TextButton onClick={onBack}>{words.back}</TextButton></div>
    </form>
  );
}

function Files({ state, busy, act, api, onBack, onGo }: { state: Work; busy: string | null; act: Act; api: TranslatorApi; onBack: () => void; onGo: () => void }) {
  const { words } = useTranslationPackWords();
  const one = (which: 'translation' | 'affidavit', label: string, how: string) => (
    <div className="space-y-2">
      <h3 className="text-sm font-medium text-slate-800">{label}<Needed /></h3>
      <p className="text-sm text-slate-600">{how}</p>
      {state.files[which] && <p className="break-all text-sm font-medium text-slate-900">✓ {state.files[which]}</p>}
      <PickFile label={busy === which ? words.sending : state.files[which] ? words.replace : words.choose} about={label} busy={busy === which} disabled={busy !== null}
        onPick={(file) => void act(which, () => api.give(which, file))} />
    </div>
  );
  const all = state.files.translation && (!state.needs_affidavit || state.files.affidavit);
  return (
    <div className="space-y-5">
      <NeededLine />
      {one('translation', words.addTranslation, words.addTranslationHow(state.standing !== 'not_certified'))}
      {state.needs_affidavit && one('affidavit', words.addAffidavit, state.rule.affidavit_means)}
      <div className="flex flex-wrap items-center gap-3"><Pill filled disabled={!all || busy !== null} onClick={onGo}>{words.goOn}</Pill><TextButton onClick={onBack}>{words.back}</TextButton></div>
    </div>
  );
}

function PickFile({ label, about, busy, disabled, onPick }: { label: string; about: string; busy: boolean; disabled: boolean; onPick: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" hidden accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" aria-label={about}
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onPick(file); }} />
      <Pill busy={busy} disabled={disabled} aria-label={`${label}: ${about}`} onClick={() => input.current?.click()}>{label}</Pill>
    </>
  );
}
