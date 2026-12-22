import { useCallback, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { clock } from './format';
import {
  BackTenIcon, CaptionsIcon, CaptionsOffIcon, ExpandIcon, ForwardTenIcon, MutedIcon, PauseIcon, PlayIcon, ReplayIcon, SettingsIcon, ShrinkIcon,
  VolumeIcon,
} from './icons';
import { usePlayerPreferences, type CaptionSize } from './preferences';
import { SeekBar } from './SeekBar';
import { SettingsPanel, type VideoResolution } from './SettingsPanel';
import { useCaptionLines } from './useCaptionLines';
import { usePlayback } from './usePlayback';
import { useProgramme, type PlayerScene } from './useProgramme';
import { useStage } from './useStage';
import { useLeaving } from '../scene/useLeaving';

export interface VideoPlayerProps {
  src: string;
  /** What the video is, for its accessible name: "The how-to video, made on a phone". */
  label: string;
  /** The captions as WebVTT text. Without them there is no captions button. */
  captionsVtt?: string | null;
  captionsLang?: string;
  /** Captions for a viewer who has never chosen. On by default: a phone often plays muted, and some viewers cannot hear. */
  captionsDefault?: boolean;
  /** The recorded length in seconds, used until the file says (a browser-made WebM often never does). */
  durationHint?: number | null;
  poster?: string;
  /**
   * The same video as recorded on other devices, offered as "Resolution" in the settings, so a page needs no device
   * buttons of its own. The product answers `onResolution` by passing that version's `src` (and its captions, length and
   * shape); the video goes on from the same place, and full screen stays.
   */
  resolutions?: VideoResolution[];
  /** The `value` of the one on show. */
  resolution?: string;
  onResolution?: (value: string) => void;
  /**
   * An opening and an ending the product draws live round the video. They are part of its length and its seek bar, and
   * never of the file, so they suit any resolution and can change without a new recording. Keep the objects steady
   * (`useMemo`).
   */
  opening?: PlayerScene | null;
  ending?: PlayerScene | null;
  /** What to try when it does not load, in the product's words: "Reload the page to get a fresh link." */
  errorHint?: string;
  /** Told when it does not load, with the words the viewer sees, so a product can report it its own way. */
  onLoadError?: (message: string) => void;
  /** Where this viewer's choices are kept. One key per product, shared by all its players. */
  storageKey?: string;
  className?: string;
  /** Set `--ai-player-accent` here (or on any ancestor) for the product's colour. */
  style?: CSSProperties;
}

const SKIP = 10;
const CAPTION_SCALE: Record<CaptionSize, number> = { small: 0.8, medium: 1, large: 1.35 };

function ControlButton({ label, onClick, pressed, expanded, hint, big, buttonRef, children }: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  expanded?: boolean;
  /** The keyboard shortcut, shown in the tooltip. */
  hint?: string;
  big?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      title={hint ? `${label} (${hint})` : label}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center justify-center rounded-full text-white outline-none transition hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white ${big ? 'h-14 w-14 bg-black/55' : 'h-10 w-10'}`}
    >
      {children}
    </button>
  );
}

/**
 * The shared video player: play, seek, skip, volume, captions (with a size), speed, resolution and full screen, one look
 * everywhere.
 *
 * It fills its parent, which owns the shape: put it in a box with an aspect ratio. A new `src` is a new video and starts
 * afresh, unless it came from the viewer picking a resolution; the viewer's choices carry over.
 *
 * ⚠ Never key this by its `src`, here or in a product, and keep the same boxes round it for every shape: a player that is
 * built again leaves full screen.
 */
export function VideoPlayer({
  src, label, captionsVtt, captionsLang = 'en', captionsDefault = true, durationHint, poster, resolutions = [], resolution = '', onResolution,
  opening, ending, errorHint, onLoadError, storageKey = 'shirahcan.video_player', className = '', style,
}: VideoPlayerProps) {
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const track = useRef<HTMLTrackElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const pointer = useRef('mouse');
  const [settings, setSettings] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const [preferences, setPreferences] = usePlayerPreferences(storageKey);

  const words = useCallback((code: number) => {
    const plays = code !== 4 || !/\.webm\b/i.test(src) || document.createElement('video').canPlayType('video/webm') !== '';
    return plays ? `The video could not load. ${errorHint ?? 'Check your connection and try again.'}` : 'This browser cannot play this video. Try a newer version of it, or another browser.';
  }, [src, errorHint]);
  const failed = useCallback((code: number) => onLoadError?.(words(code)), [onLoadError, words]);
  const p = useProgramme(usePlayback(video, { src, durationHint, preferences, setPreferences, onError: failed }), video, audio, { src, opening, ending, rate: preferences.rate });
  // The poster stands until Play; without one, the opening does, already drawn.
  const scene = p.part !== 'video' && (p.started || !poster) ? p.part : null;
  const leaving = useLeaving(scene);
  const stage = useStage(root, video);
  const { wake, rest, compact } = stage;

  const hasCaptions = Boolean(captionsVtt);
  const captions = hasCaptions && (preferences.captions ?? captionsDefault);
  const lines = useCaptionLines(video, track, captions, src);
  const toggleCaptions = () => setPreferences({ captions: !captions });
  const pickResolution = (value: string) => {
    if (value === resolution) return;
    p.keepPlace();
    onResolution?.(value);
  };
  const closeSettings = useCallback(() => setSettings(false), []);

  const silent = p.muted || p.volume === 0;
  const visible = p.error === null && (!p.playing || stage.awake || settings || keyboard);
  const playName = p.playing ? 'Pause' : p.ended ? 'Replay' : 'Play';
  const playIcon = (size: number) => (p.playing ? <PauseIcon size={size} /> : p.ended ? <ReplayIcon size={size} /> : <PlayIcon size={size} />);

  const press = () => {
    if (p.error !== null) return;
    // A finger has no hover, so the first tap on a playing video brings the controls and the next sends them away.
    if (pointer.current === 'touch' && p.playing) (visible ? rest : wake)();
    else p.toggle();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || p.error !== null) return;
    const on = e.target as HTMLElement;
    if (on.closest('[data-player-settings]')) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if ((key === ' ' || key === 'Enter') && on.tagName === 'BUTTON') return;
    if (key.startsWith('Arrow') && on.dataset.playerVolume !== undefined) return;
    const act: Record<string, () => void> = {
      ' ': p.toggle, k: p.toggle, ArrowLeft: () => p.skip(-5), ArrowRight: () => p.skip(5), j: () => p.skip(-SKIP), l: () => p.skip(SKIP),
      ArrowUp: () => p.setVolume(p.volume + 0.1), ArrowDown: () => p.setVolume(p.volume - 0.1), m: p.toggleMute,
      Home: () => p.seek(0), End: () => p.seek(p.duration),
      ...(hasCaptions ? { c: toggleCaptions } : {}),
      ...(stage.fullscreenOffered ? { f: stage.toggleFullscreen } : {}),
    };
    const run = /^[0-9]$/.test(key) ? () => p.seek((p.duration * Number(key)) / 10) : act[key];
    if (!run) return;
    e.preventDefault();
    // The page has shortcuts of its own (a bare "k" or "/"); a key the player used is not also theirs.
    e.stopPropagation();
    run();
    wake();
  };

  return (
    <div
      ref={root}
      role="region"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => { pointer.current = e.pointerType || 'mouse'; }}
      onPointerMove={(e) => { if (e.pointerType !== 'touch') wake(); }}
      onPointerLeave={(e) => { if (e.pointerType !== 'touch') rest(); }}
      onFocus={(e) => {
        // The controls never fade from under a keyboard. A focus left by a press does not hold them.
        let seen = false;
        try { seen = e.target !== e.currentTarget && e.target.matches(':focus-visible'); } catch { /* an engine without the selector */ }
        setKeyboard(seen);
      }}
      onBlur={() => setKeyboard(false)}
      className={`relative h-full w-full select-none overflow-hidden bg-slate-950 text-left outline-none ${visible || p.error !== null ? '' : 'cursor-none'} ${className}`}
      style={{ containerType: 'inline-size', '--player-accent': 'var(--ai-player-accent, var(--ai-accent, #ffffff))', ...style } as CSSProperties}
    >
      <video
        ref={video}
        src={src}
        poster={poster}
        playsInline
        preload="metadata"
        aria-label={label}
        className="block h-full w-full object-contain"
        onClick={press}
        onDoubleClick={() => { if (pointer.current !== 'touch' && stage.fullscreenOffered) stage.toggleFullscreen(); }}
        {...p.events}
        onPlay={(e) => { p.events.onPlay?.(e); wake(); }}
      >
        {captionsVtt ? <track key={src} ref={track} kind="captions" srcLang={captionsLang} label="Captions" src={`data:text/vtt;charset=utf-8,${encodeURIComponent(captionsVtt)}`} /> : null}
      </video>

      {opening || ending ? <audio ref={audio} preload="auto" data-player-narration="" /> : null}
      {/* Presses go through to the video beneath, so a tap on a scene does what a tap on the picture does. */}
      {(['opening', 'ending'] as const).map((which) => {
        const s = which === 'opening' ? opening : ending;
        if (!s || p.error !== null || (scene !== which && leaving !== which)) return null;
        const here = scene === which;
        return (
          <div key={which} data-player-scene={which} className="pointer-events-none absolute inset-0 overflow-hidden">
            {s.render({ time: here && p.started ? p.sceneTime : s.duration, playing: here && p.playing, rate: preferences.rate, leaving: !here })}
          </div>
        );
      })}

      {lines.length > 0 && p.error === null && p.part === 'video' ? (
        <div
          data-player-captions=""
          className="pointer-events-none absolute inset-x-3 z-10 text-center font-medium leading-snug text-white transition-[bottom]"
          style={{ bottom: visible ? '5rem' : '0.75rem', fontSize: `calc(clamp(0.875rem, 2.4cqw, 2rem) * ${CAPTION_SCALE[preferences.captionSize]})` }}
        >
          <span className="box-decoration-clone rounded bg-black/75 px-2 py-0.5">
            {lines.map((l, i) => <span key={i}>{i > 0 ? <br /> : null}{l}</span>)}
          </span>
        </div>
      ) : null}

      {p.error !== null ? (
        <div role="alert" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-slate-950/90 p-4 text-center text-sm text-white">
          <p className="m-0 max-w-sm">{words(p.error)}</p>
          <button type="button" onClick={p.retry} className="min-h-10 rounded-full bg-white px-5 text-sm font-semibold text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black">
            Try again
          </button>
          {/* The settings are out of reach here, and another version may well load. */}
          {resolutions.length > 1 ? (
            <div className="flex flex-wrap justify-center gap-1">
              {resolutions.filter((r) => r.value !== resolution).map((r) => (
                <button key={r.value} type="button" onClick={() => pickResolution(r.value)} className="min-h-10 rounded-full px-4 text-sm text-white underline underline-offset-4 outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white">
                  Watch the {r.name.toLowerCase()} version
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {p.waiting && p.error === null ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <span role="status" aria-label="Loading the video" className="h-12 w-12 animate-spin rounded-full border-4 border-white/30 border-t-white" />
        </div>
      ) : null}

      {/* The middle of the picture: on a small player, play and skip; on a wide one, only the opening Play or Replay. */}
      {p.error === null && !p.waiting && !settings ? (
        <div className={`pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-4 pb-8 transition-opacity ${visible ? 'opacity-100' : 'opacity-0'}`}>
          {compact ? (
            <div className={`flex items-center gap-4 ${visible ? 'pointer-events-auto' : ''}`}>
              {p.started ? <ControlButton label={`Back ${SKIP} seconds`} onClick={() => p.skip(-SKIP)}><BackTenIcon size={26} /></ControlButton> : null}
              <ControlButton label={playName} onClick={p.toggle} big>{playIcon(28)}</ControlButton>
              {p.started ? <ControlButton label={`Forward ${SKIP} seconds`} onClick={() => p.skip(SKIP)}><ForwardTenIcon size={26} /></ControlButton> : null}
            </div>
          ) : !p.playing && (!p.started || p.ended) ? (
            // The row below has the same button for a keyboard and a screen reader; this one is the big target for a mouse.
            <button type="button" aria-hidden tabIndex={-1} onClick={p.toggle} className="pointer-events-auto flex h-20 w-20 items-center justify-center rounded-full bg-black/55 text-white transition hover:bg-black/70">
              {playIcon(36)}
            </button>
          ) : null}
        </div>
      ) : null}

      {settings ? (
        <SettingsPanel
          trigger={settingsButton}
          resolutions={resolutions}
          resolution={resolution}
          onResolution={pickResolution}
          rate={preferences.rate}
          onRate={p.setRate}
          captionSize={hasCaptions ? preferences.captionSize : null}
          onCaptionSize={(captionSize) => setPreferences({ captionSize })}
          onClose={closeSettings}
        />
      ) : null}

      <div
        data-player-controls=""
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-2 pb-1 pt-6 transition-opacity sm:px-3 ${visible ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      >
        <div className="px-2"><SeekBar time={p.time} duration={p.duration} buffered={p.buffered} onSeek={p.seek} /></div>
        <div className="flex items-center gap-0.5 text-white">
          {compact ? null : (
            <>
              <ControlButton label={playName} onClick={p.toggle} hint="space">{playIcon(22)}</ControlButton>
              <ControlButton label={`Back ${SKIP} seconds`} onClick={() => p.skip(-SKIP)} hint="J"><BackTenIcon size={22} /></ControlButton>
              <ControlButton label={`Forward ${SKIP} seconds`} onClick={() => p.skip(SKIP)} hint="L"><ForwardTenIcon size={22} /></ControlButton>
            </>
          )}
          <ControlButton label={silent ? 'Unmute' : 'Mute'} onClick={p.toggleMute} hint="M">{silent ? <MutedIcon /> : <VolumeIcon />}</ControlButton>
          {/* Phones set the volume with their own buttons (an iPhone refuses a page's), so the slider is for a mouse. */}
          {compact ? null : (
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={silent ? 0 : p.volume}
              onChange={(e) => p.setVolume(Number(e.target.value))}
              aria-label="Volume"
              aria-valuetext={`${Math.round((silent ? 0 : p.volume) * 100)}%`}
              data-player-volume=""
              className="mr-1 hidden h-1 w-20 cursor-pointer accent-white outline-none focus-visible:ring-2 focus-visible:ring-white [@media(hover:hover)]:block"
            />
          )}
          {/* A phone video on a short laptop window is about 215 px wide: the time gives way, never the full screen button. */}
          <span className="whitespace-nowrap px-1 text-xs tabular-nums sm:text-sm [@container_(max-width:269px)]:hidden">
            {clock(p.time)}{p.duration > 0 ? ` / ${clock(p.duration)}` : ''}
          </span>
          <span className="flex-1" />
          {hasCaptions ? (
            <ControlButton label="Captions" pressed={captions} onClick={toggleCaptions} hint={captions ? 'on, C turns them off' : 'off, C turns them on'}>
              {captions ? <CaptionsIcon size={22} /> : <CaptionsOffIcon size={22} />}
            </ControlButton>
          ) : null}
          <ControlButton buttonRef={settingsButton} label="Settings" expanded={settings} onClick={() => setSettings(!settings)}><SettingsIcon /></ControlButton>
          {stage.fullscreenOffered ? (
            <ControlButton label={stage.fullscreen ? 'Exit full screen' : 'Full screen'} onClick={stage.toggleFullscreen} hint="F">
              {stage.fullscreen ? <ShrinkIcon /> : <ExpandIcon />}
            </ControlButton>
          ) : null}
        </div>
      </div>
    </div>
  );
}
