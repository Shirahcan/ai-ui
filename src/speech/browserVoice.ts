/**
 * Which of the device's own voices reads when the studio voice is late (1.162, Portify plan assistant-voices 03b, owner
 * 2026-12-19: "Porter should use a male voice while Mira female").
 *
 * ⚠ BROWSERS DO NOT SAY A VOICE'S GENDER. `SpeechSynthesisVoice` has a name and a language, nothing more, so gender is
 * read from the well-known names the big platforms ship ("Microsoft David", "Google UK English Female", "Samantha").
 * A voice whose name says nothing is neither; when no voice matches, the language match (or the device default) reads.
 */

export type VoiceGender = 'female' | 'male' | 'neutral';

/** What the reader asked for: the language, and where known the picked voice's gender and accent. */
export interface BrowserVoiceWish {
  lang?: string;
  gender?: VoiceGender | null;
  accent?: string | null;
}

const FEMALE = /\b(female|woman|zira|aria|jenny|samantha|victoria|karen|moira|tessa|fiona|susan|hazel|libby|sonia|natasha|clara|emma|ava|allison|serena|catherine|kate|amelie|amélie|denise|julie|helena|paulina|monica|mónica|elsa|alice|sara|joanna|salli|kimberly|ivy|kendra|nicole|olivia|amy|emily|michelle|heather|linda|heera|kalpana|neerja|swara)\b/i;
const MALE = /\b(male|man|david|mark|guy|george|ryan|daniel|alex|fred|tom|oliver|thomas|arthur|christopher|eric|brian|andrew|liam|william|james|matthew|justin|joey|russell|ravi|prabhat|henri|claude|paul|pablo|jorge|diego|stefan|luca|rishi|aaron|gordon|lee|reed|rocko|grandpa|eddy)\b/i;

/** The gender a voice's name tells, or null when it tells nothing. */
export function genderOfVoiceName(name: string): VoiceGender | null {
  // Female first: "Google UK English Female" holds no male word, but a female NAME beats a stray male token.
  if (FEMALE.test(name)) return 'female';
  if (MALE.test(name)) return 'male';

  return null;
}

/** The region an accent is spoken in, as a BCP 47 suffix: "British" reads with an en-GB voice. */
const ACCENT_REGION: Record<string, string> = {
  american: 'us', british: 'gb', english: 'gb', australian: 'au', canadian: 'ca', irish: 'ie', indian: 'in',
  scottish: 'gb', 'south african': 'za', 'new zealand': 'nz',
};

/**
 * The best device voice for `wish`, or undefined to let the browser choose. Order: same language; then same region
 * (accent); then same gender; then on-device over network voices.
 */
export function pickBrowserVoice(voices: SpeechSynthesisVoice[], wish: BrowserVoiceWish): SpeechSynthesisVoice | undefined {
  const lang = (wish.lang ?? '').toLowerCase();
  const primary = lang.slice(0, 2);
  if (primary === '') return undefined;
  const region = (wish.accent ? ACCENT_REGION[wish.accent.trim().toLowerCase()] : undefined) ?? lang.split('-')[1];
  const sameLanguage = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(primary));
  if (sameLanguage.length === 0) return undefined;

  const score = (v: SpeechSynthesisVoice): number => {
    const vRegion = v.lang.toLowerCase().replace('_', '-').split('-')[1];
    let s = 0;
    if (wish.gender && wish.gender !== 'neutral' && genderOfVoiceName(v.name) === wish.gender) s += 4;
    if (region && vRegion === region) s += 2;
    if (v.localService) s += 1;

    return s;
  };

  return [...sameLanguage].sort((a, b) => score(b) - score(a))[0];
}

/** How long a reading waits for the device's voices when the browser has none to give yet. */
export const BROWSER_VOICES_WAIT_MS = 1000;

/** A device that gave no voices in that time is not waited for again: it reads in its default voice, at once. */
let deviceHasNoVoices = false;

function currentVoices(): SpeechSynthesisVoice[] {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis.getVoices() : [];
}

/**
 * Ask the browser for its voices before anybody presses the speaker (1.176).
 *
 * ⚠ CHROME ANSWERS THE FIRST `getVoices()` ON A PAGE WITH AN EMPTY LIST and only then starts loading them (measured
 * on MployNow's production, 2026-12-22: 0, then 3 a moment later). Asked for the first time at the press, there was
 * nothing to pick from, and a female assistant read in the device's default, a male voice on Windows.
 */
export function warmBrowserVoices(): void {
  currentVoices();
}

/**
 * Call `use` with the device's voices: at once when they are there, else when `voiceschanged` brings them, else with
 * an empty list after {@link BROWSER_VOICES_WAIT_MS}. Returns a cancel, after which `use` is never called.
 */
export function withBrowserVoices(use: (voices: SpeechSynthesisVoice[]) => void): () => void {
  const voices = currentVoices();
  const synth = window.speechSynthesis;
  // Some browsers' `speechSynthesis` has no events to wait for.
  if (voices.length > 0 || deviceHasNoVoices || typeof synth.addEventListener !== 'function') {
    use(voices);

    return () => undefined;
  }

  const stopWaiting = () => {
    window.clearTimeout(timer);
    synth.removeEventListener('voiceschanged', onChange);
  };
  const onChange = () => {
    const loaded = synth.getVoices();
    if (loaded.length === 0) return;
    stopWaiting();
    use(loaded);
  };
  const timer = window.setTimeout(() => {
    stopWaiting();
    const late = synth.getVoices();
    deviceHasNoVoices = late.length === 0;
    use(late);
  }, BROWSER_VOICES_WAIT_MS);
  synth.addEventListener('voiceschanged', onChange);

  return stopWaiting;
}
