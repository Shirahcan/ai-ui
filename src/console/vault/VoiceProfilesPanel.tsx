'use client';

/**
 * Voice profiles (Portify plan free-voice-narration 01a, 2026-12-19): which voice each speech provider uses when a
 * product asks for "Warm" or "Neutral". Provider voices change on the providers' schedule, so this is an admin edit,
 * never a deploy. A provider left blank is SKIPPED for that profile (never handed a guessed voice), and the panel says
 * so in words, because that is the rule that decides whether a demo can change speaker.
 *
 * ⚠ OPT-IN (`<AiVault voiceProfiles />`) and loaded on its own, so a product that has not wired the proxy keeps its vault.
 */

import { useCallback, useEffect, useState } from 'react';
import { MoreVertical } from './icons';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  useToast,
} from './ui';
import { reportErrorToPorter } from './bridge';
import { getVaultVoiceProfiles, resetVaultVoiceProfile, setVaultVoiceProfile, type VaultVoiceProfile } from './api';

const GLASS = 'bg-[var(--ai-surface)] border border-[var(--ai-border)] rounded-[var(--ai-radius)]';
const FIELD =
  'w-full rounded-xl border border-[var(--ai-border)] bg-[var(--ai-surface)] px-3 py-2 text-sm text-[var(--ai-fg)] outline-none focus:border-[var(--ai-accent)] placeholder:text-[var(--ai-muted)]';
const LABEL = 'block text-xs font-bold text-[var(--ai-fg)] mb-1.5';

/** The order the speech waterfall tries providers in (Kokoro first: free and unlimited). */
const PROVIDER_ORDER = ['kokoro', 'gemini', 'openai'];
const PROVIDER_NAMES: Record<string, string> = { kokoro: 'Kokoro', gemini: 'Gemini', openai: 'OpenAI' };
const providerName = (p: string) => PROVIDER_NAMES[p] ?? p;
/** Known providers in waterfall order; any provider this panel does not know yet goes last. */
const rank = (p: string) => (PROVIDER_ORDER.includes(p) ? PROVIDER_ORDER.indexOf(p) : PROVIDER_ORDER.length);
const ordered = (providers: string[]) => [...providers].sort((a, b) => rank(a) - rank(b));

interface Sound {
  gender: string;
  accent: string;
  language: string;
  description: string;
}
const NO_SOUND: Sound = { gender: '', accent: '', language: '', description: '' };

/** "Male, American": how a profile sounds, in the words a person picks by. */
export function soundOf(row: Pick<VaultVoiceProfile, 'gender' | 'accent'>): string {
  const gender = row.gender && row.gender !== 'neutral' ? row.gender.charAt(0).toUpperCase() + row.gender.slice(1) : null;

  return [gender, row.accent].filter(Boolean).join(', ');
}

export function VoiceProfilesPanel() {
  const { toast } = useToast();
  const [rows, setRows] = useState<VaultVoiceProfile[] | null>(null);
  const [providers, setProviders] = useState<string[]>(PROVIDER_ORDER);
  const [editing, setEditing] = useState<VaultVoiceProfile | null>(null);
  const [resetting, setResetting] = useState<VaultVoiceProfile | null>(null);
  const [label, setLabel] = useState('');
  const [voices, setVoices] = useState<Record<string, string>>({});
  // What it sounds like (1.162): the words a person picks a voice by in the chat panel.
  const [sound, setSound] = useState<Sound>(NO_SOUND);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const out = await getVaultVoiceProfiles();
      setRows(out.voice_profiles);
      if (out.providers.length > 0) setProviders(ordered(out.providers));
    } catch (err) {
      reportErrorToPorter(err as Error);
      setRows([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const open = (row: VaultVoiceProfile) => {
    setEditing(row);
    setLabel(row.label);
    setVoices({ ...row.voices });
    setSound({ gender: row.gender ?? '', accent: row.accent ?? '', language: row.language ?? '', description: row.description ?? '' });
    setError(null);
  };

  const filled = Object.values(voices).filter((v) => v.trim() !== '').length;

  const save = async () => {
    if (!editing) return;
    if (label.trim() === '') {
      setError('Give the profile a name people will recognise, such as "Warm".');
      return;
    }
    if (filled === 0) {
      setError('Enter a voice for at least one provider.');
      return;
    }
    setBusy(true);
    try {
      const said = (v: string) => (v.trim() === '' ? null : v.trim());
      await setVaultVoiceProfile({
        key: editing.key,
        label: label.trim(),
        voices,
        gender: said(sound.gender),
        accent: said(sound.accent),
        language: said(sound.language),
        description: said(sound.description),
      });
      toast({ title: `${label.trim()} saved`, description: 'The next clip made in this profile uses these voices.' });
      setEditing(null);
      await load();
    } catch (err) {
      reportErrorToPorter(err as Error);
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!resetting) return;
    setBusy(true);
    try {
      await resetVaultVoiceProfile({ key: resetting.key });
      toast({ title: `${resetting.label} is back on the shipped voices` });
      setResetting(null);
      await load();
    } catch (err) {
      reportErrorToPorter(err as Error);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (row: VaultVoiceProfile) => {
    try {
      await navigator.clipboard.writeText(row.key);
      toast({ title: 'Copied', description: row.key });
    } catch (err) {
      reportErrorToPorter(err as Error);
    }
  };

  return (
    <section className={`${GLASS} p-5 sm:p-6`}>
      <h2 className="mb-1 text-base font-bold text-[var(--ai-fg)]">Voice profiles</h2>
      <p className="mb-4 max-w-prose text-xs text-[var(--ai-muted)]">
        A product asks for a profile, such as Warm, and each speech provider reads it in the voice set here. Providers are tried
        in the order shown. A provider with no voice is skipped for that profile, so a narration never switches to a voice
        nobody chose.
      </p>

      {rows === null ? (
        <p className="text-sm text-[var(--ai-muted)]">Loading...</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-[var(--ai-muted)]">No voice profiles could be read. Refresh to try again.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs font-bold text-[var(--ai-muted)]">
                <th className="py-2 pr-3">Profile</th>
                <th className="py-2 pr-3">Voices, in the order tried</th>
                <th className="py-2 pr-3">State</th>
                <th className="w-12 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ai-border)]">
              {rows.map((r) => (
                <tr key={r.key} className={r.enabled ? '' : 'opacity-60'}>
                  <td className="py-2.5 pr-3 align-top">
                    <div className="font-bold text-[var(--ai-fg)]">{r.label}</div>
                    {soundOf(r) && <div className="text-xs text-[var(--ai-fg)]">{soundOf(r)}</div>}
                    <div className="text-xs text-[var(--ai-muted)]">{r.key}</div>
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="flex flex-wrap gap-1.5">
                      {providers.map((p) => {
                        const v = r.voices[p];
                        return (
                          <span
                            key={p}
                            className={
                              'inline-flex items-baseline gap-1 rounded-full border px-2.5 py-0.5 text-xs ' +
                              (v ? 'border-[var(--ai-border)] text-[var(--ai-fg)]' : 'border-dashed border-[var(--ai-border)] text-[var(--ai-muted)]')
                            }
                          >
                            <span className="font-bold">{providerName(p)}</span>
                            <span>{v ?? 'skipped'}</span>
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 align-top">
                    <span className={'text-xs font-bold ' + (!r.enabled ? 'text-[var(--ai-muted)]' : r.configured ? 'text-emerald-700' : 'text-amber-700')}>
                      {!r.enabled ? 'Switched off' : r.configured ? 'Decided' : 'Shipped default'}
                    </span>
                    {r.set_by && <div className="text-xs text-[var(--ai-muted)]">by {r.set_by}</div>}
                  </td>
                  <td className="py-2.5 align-top">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label={`Actions for ${r.label}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--ai-muted)] outline-none hover:bg-[var(--ai-accent-soft)]"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => open(r)}>Change voices</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void copy(r)}>Copy</DropdownMenuItem>
                        {r.configured && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-red-600" onSelect={() => setResetting(r)}>
                              Reset to shipped voices
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.label} voices</DialogTitle>
            <DialogDescription>
              Type each provider&apos;s own voice name. Leave one blank to skip that provider for this profile.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className={LABEL} htmlFor="voice-profile-label">
                Name
              </label>
              <input
                id="voice-profile-label"
                className={FIELD}
                value={label}
                onChange={(e) => {
                  setLabel(e.target.value);
                  setError(null);
                }}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className={LABEL} htmlFor="voice-profile-gender">
                  Sounds
                </label>
                <select
                  id="voice-profile-gender"
                  className={FIELD}
                  value={sound.gender}
                  onChange={(e) => setSound((cur) => ({ ...cur, gender: e.target.value }))}
                >
                  <option value="">Not said</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="neutral">Neutral</option>
                </select>
              </div>
              <div>
                <label className={LABEL} htmlFor="voice-profile-accent">
                  Accent
                </label>
                <input
                  id="voice-profile-accent"
                  className={FIELD}
                  placeholder="American"
                  maxLength={24}
                  value={sound.accent}
                  onChange={(e) => setSound((cur) => ({ ...cur, accent: e.target.value }))}
                />
              </div>
              <div>
                <label className={LABEL} htmlFor="voice-profile-language">
                  Language
                </label>
                <input
                  id="voice-profile-language"
                  className={FIELD}
                  placeholder="en"
                  maxLength={8}
                  value={sound.language}
                  onChange={(e) => setSound((cur) => ({ ...cur, language: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <label className={LABEL} htmlFor="voice-profile-description">
                Description
              </label>
              <input
                id="voice-profile-description"
                className={FIELD}
                placeholder="Calm and steady"
                maxLength={160}
                value={sound.description}
                onChange={(e) => setSound((cur) => ({ ...cur, description: e.target.value }))}
              />
              <p className="mt-1 text-xs text-[var(--ai-muted)]">People choose a voice by these words in the chat panel.</p>
            </div>
            {providers.map((p) => (
              <div key={p}>
                <label className={LABEL} htmlFor={`voice-profile-${p}`}>
                  {providerName(p)} voice
                </label>
                <input
                  id={`voice-profile-${p}`}
                  className={FIELD}
                  placeholder="Skipped"
                  value={voices[p] ?? ''}
                  onChange={(e) => {
                    setVoices((cur) => ({ ...cur, [p]: e.target.value }));
                    setError(null);
                  }}
                />
              </div>
            ))}
            {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[var(--ai-danger)]">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} className="whitespace-nowrap">
              Cancel
            </Button>
            <Button onClick={() => void save()} disabled={busy} className="whitespace-nowrap">
              {busy ? 'Saving...' : 'Save voices'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={resetting !== null} onOpenChange={(o) => !o && setResetting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset to the shipped voices?</AlertDialogTitle>
            <AlertDialogDescription>
              {resetting?.label} goes back to the voices the service ships with. A profile you created yourself is removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setResetting(null)} disabled={busy}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => void reset()} disabled={busy}>
              {busy ? 'Resetting...' : 'Reset'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
