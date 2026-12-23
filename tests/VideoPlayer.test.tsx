import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock, spokenTime } from '../src/player/format';
import { VideoPlayer } from '../src/player';

const VTT = 'WEBVTT\n\n00:00.000 --> 00:02.000\nOpen your documents step';

/** jsdom plays nothing: give the element the few media parts the player reads, driven by the events a browser fires. */
function media(el: HTMLVideoElement, duration: number) {
  let paused = true;
  Object.defineProperty(el, 'paused', { configurable: true, get: () => paused });
  Object.defineProperty(el, 'duration', { configurable: true, value: duration });
  el.play = vi.fn(async () => { paused = false; fireEvent.play(el); });
  el.pause = vi.fn(() => { paused = true; fireEvent.pause(el); });
  el.load = vi.fn();
  fireEvent.loadedMetadata(el);
}

function open(props: Partial<React.ComponentProps<typeof VideoPlayer>> = {}, duration = 90) {
  const view = render(<VideoPlayer src="/v.webm" label="The demo video" captionsVtt={VTT} {...props} />);
  const el = view.container.querySelector('video')!;
  media(el, duration);
  return { ...view, el, region: screen.getByRole('region', { name: 'The demo video' }) };
}

const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe('playing', () => {
  it('reads its state from the video, not from the press', () => {
    const { el } = open();
    fireEvent.click(button('Play'));
    expect(el.play).toHaveBeenCalled();
    fireEvent.click(button('Pause'));
    expect(button('Play')).toBeTruthy();
    // Paused by something else (a phone call, another tab): the button follows.
    fireEvent.play(el);
    expect(button('Pause')).toBeTruthy();
    fireEvent.ended(el);
    expect(button('Replay')).toBeTruthy();
  });

  it('skips ten seconds and never past either end', () => {
    const { el } = open();
    fireEvent.click(button('Forward 10 seconds'));
    expect(el.currentTime).toBe(10);
    fireEvent.click(button('Back 10 seconds'));
    fireEvent.click(button('Back 10 seconds'));
    expect(el.currentTime).toBe(0);
  });

  it('seeks once, when the bar is let go', () => {
    const { el } = open();
    const bar = screen.getByRole('slider', { name: 'Seek' }) as HTMLInputElement;
    fireEvent.input(bar, { target: { value: '30' } });
    expect(el.currentTime).toBe(0);
    expect(bar.getAttribute('aria-valuetext')).toBe('30 seconds of 1 minute 30 seconds');
    act(() => { bar.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(el.currentTime).toBe(30);
  });

  it('draws the recorded length when the file does not know its own', () => {
    open({ durationHint: 75 }, Infinity);
    expect(screen.getByText('0:00 / 1:15')).toBeTruthy();
    expect((screen.getByRole('slider', { name: 'Seek' }) as HTMLInputElement).max).toBe('75');
  });
});

describe('captions', () => {
  it('start on, turn off, and stay off for the next video', () => {
    open();
    expect(button('Captions').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Captions'));
    expect(button('Captions').getAttribute('aria-pressed')).toBe('false');
    cleanup();
    open({ src: '/another.webm' });
    expect(button('Captions').getAttribute('aria-pressed')).toBe('false');
  });

  it('take the product default until the viewer chooses', () => {
    open({ captionsDefault: false });
    expect(button('Captions').getAttribute('aria-pressed')).toBe('false');
  });

  it('offer nothing on a video that has none', () => {
    open({ captionsVtt: null });
    expect(screen.queryByRole('button', { name: 'Captions' })).toBeNull();
    fireEvent.click(button('Settings'));
    expect(screen.queryByText('Caption size')).toBeNull();
  });
});

describe('settings', () => {
  it('sets the speed and keeps it', () => {
    const { el } = open();
    fireEvent.click(button('Settings'));
    fireEvent.click(screen.getByLabelText('1.5x'));
    expect(el.playbackRate).toBe(1.5);
    cleanup();
    expect(open({ src: '/another.webm' }).el.playbackRate).toBe(1.5);
  });

  it('closes on Escape without closing the dialog it sits in', () => {
    const outer = vi.fn();
    document.addEventListener('keydown', outer, true);
    open();
    fireEvent.click(button('Settings'));
    fireEvent.keyDown(screen.getByLabelText('1x'), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Video settings' })).toBeNull();
    expect(outer).not.toHaveBeenCalled();
    fireEvent.keyDown(button('Settings'), { key: 'Escape' });
    expect(outer).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', outer, true);
  });
});

describe('the keyboard', () => {
  it('plays, seeks, mutes and toggles captions', () => {
    const { el, region } = open();
    fireEvent.keyDown(region, { key: 'k' });
    expect(el.play).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(el.currentTime).toBe(5);
    fireEvent.keyDown(region, { key: '5' });
    expect(el.currentTime).toBe(45);
    fireEvent.keyDown(region, { key: 'm' });
    expect(el.muted).toBe(true);
    fireEvent.keyDown(region, { key: 'c' });
    expect(button('Captions').getAttribute('aria-pressed')).toBe('false');
  });

  it('leaves Space on a button to that button, and a browser shortcut to the browser', () => {
    const { el, region } = open();
    fireEvent.keyDown(button('Mute'), { key: ' ' });
    fireEvent.keyDown(region, { key: 'k', ctrlKey: true });
    expect(el.play).not.toHaveBeenCalled();
  });
});

describe('sound', () => {
  it('comes back at the last level heard after being dragged to nought', () => {
    const { el } = open();
    const slider = screen.getByRole('slider', { name: 'Volume', hidden: true });
    fireEvent.input(slider, { target: { value: '0.6' } });
    fireEvent.input(slider, { target: { value: '0' } });
    expect(el.muted).toBe(true);
    fireEvent.click(button('Unmute'));
    expect(el.muted).toBe(false);
    expect(el.volume).toBe(0.6);
  });
});

describe('resolution', () => {
  const RESOLUTIONS = [{ value: 'd', name: 'Desktop', detail: '1440 × 900' }, { value: 'p', name: 'Phone', detail: '390 × 844' }];

  function Two({ onLoadError }: { onLoadError?: (m: string) => void }) {
    const [at, setAt] = useState('d');
    return (
      <VideoPlayer src={at === 'd' ? '/desk.webm' : '/phone.webm'} label="The demo video" captionsVtt={VTT} durationHint={at === 'd' ? 100 : 50}
        resolutions={RESOLUTIONS} resolution={at} onResolution={setAt} onLoadError={onLoadError} />
    );
  }
  const resolution = () => screen.getByRole('combobox', { name: 'Resolution' });
  const pick = (value: string) => fireEvent.change(resolution(), { target: { value } });
  function openTwo() {
    const { container } = render(<Two />);
    const el = container.querySelector('video')!;
    media(el, 100);
    return { container, el, region: screen.getByRole('region', { name: 'The demo video' }) };
  }

  it('changes the file in the same player, so full screen stays, and goes on from the same part, playing', () => {
    const { container, el, region } = openTwo();
    fireEvent.click(button('Play'));
    el.currentTime = 40;
    fireEvent.timeUpdate(el);
    fireEvent.click(button('Settings'));
    pick('p');

    expect(container.querySelector('video')).toBe(el);
    expect(screen.getByRole('region', { name: 'The demo video' })).toBe(region);
    expect(el.getAttribute('src')).toBe('/phone.webm');
    // The element's own reset to nought, before the new file is known, does not move the bar.
    el.currentTime = 0;
    fireEvent.timeUpdate(el);
    expect(screen.getByText('0:20 / 0:50')).toBeTruthy();
    vi.mocked(el.play).mockClear();
    media(el, 50);
    expect(el.currentTime).toBe(20);
    expect(el.play).toHaveBeenCalled();
    expect((resolution() as HTMLSelectElement).selectedOptions[0]!.text).toBe('Phone (390 × 844)');
  });

  it('is one list, focused as the settings open, whose keys are its own', () => {
    const { el } = openTwo();
    fireEvent.click(button('Settings'));
    expect(document.activeElement).toBe(resolution());
    el.currentTime = 40;
    fireEvent.keyDown(resolution(), { key: 'ArrowRight' });
    expect(el.currentTime).toBe(40);
  });

  it('stays paused when it was paused, and opens at the start when it had not begun', () => {
    const { el } = openTwo();
    fireEvent.click(button('Settings'));
    pick('p');
    media(el, 50);
    expect(el.play).not.toHaveBeenCalled();
    expect(button('Play')).toBeTruthy();
    expect(el.currentTime).toBe(0);
  });

  it('offers the other version when one does not load', () => {
    const { el } = openTwo();
    fireEvent.error(el);
    fireEvent.click(button('Watch the phone version'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(el.getAttribute('src')).toBe('/phone.webm');
  });

  it('is not offered for a video with one version', () => {
    open({ resolutions: RESOLUTIONS.slice(0, 1), resolution: 'd' });
    fireEvent.click(button('Settings'));
    expect(screen.queryByText('Resolution')).toBeNull();
  });
});

it('says why a video did not load, tells the product, and tries again from where it was', () => {
  const onLoadError = vi.fn();
  const { el } = open({ src: '/v.mp4', errorHint: 'Reload the page to get a fresh link.', onLoadError });
  el.currentTime = 20;
  fireEvent.error(el);
  const words = 'The video could not load. Reload the page to get a fresh link.';
  expect(screen.getByRole('alert').textContent).toContain(words);
  expect(onLoadError).toHaveBeenCalledWith(words);
  fireEvent.click(button('Try again'));
  expect(el.load).toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
  el.currentTime = 0;
  fireEvent.loadedMetadata(el);
  expect(el.currentTime).toBe(20);
});

it('writes times as a clock and as words', () => {
  expect([clock(5), clock(65), clock(3723), clock(NaN)]).toEqual(['0:05', '1:05', '1:02:03', '0:00']);
  expect([spokenTime(0), spokenTime(61), spokenTime(3600)]).toEqual(['0 seconds', '1 minute 1 second', '1 hour']);
});
