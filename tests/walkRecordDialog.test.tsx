import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemoRecorder } from '../src/qa/walk/RecordDialog';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const props = {
  title: 'A client pays', startRun: vi.fn(), runStatus: vi.fn(), stopRun: vi.fn(), clipFor: vi.fn(), upload: vi.fn(),
};

/** The Record dialog (Portify plan porter-walkthrough-demos 06d): both voices, each disabled with its reason. */
describe('DemoRecorder', () => {
  it('offers both voices and says why one cannot be used', async () => {
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [], addEventListener: vi.fn(), removeEventListener: vi.fn() }, configurable: true });
    await act(async () => {
      render(<DemoRecorder {...props} studioVoices={[]} studioUnavailable="No speech credential is set up in the AI console." />);
    });
    expect(await screen.findByText('This browser has no voices to read with.', undefined, { timeout: 3000 })).toBeTruthy();

    expect(screen.getByText('Studio voice')).toBeTruthy();
    expect(screen.getByText('No speech credential is set up in the AI console.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Start recording' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('leaves out loading and fades between pages unless told otherwise, only with the studio voice', async () => {
    for (const api of ['MediaStreamTrackProcessor', 'MediaStreamTrackGenerator', 'VideoFrame', 'OffscreenCanvas']) vi.stubGlobal(api, class {});
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ name: 'Daniel' }], addEventListener: vi.fn(), removeEventListener: vi.fn() }, configurable: true });
    await act(async () => {
      render(<DemoRecorder {...props} studioVoices={[{ id: 'nova', label: 'Nova (warm)' }]} />);
    });
    const box = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
    expect(box(/Leave out loading/).checked).toBe(true);
    expect(box(/Fade between pages/).checked).toBe(true);
    // Nothing is cut when loading stays in, so there is nothing to fade.
    fireEvent.click(box(/Leave out loading/));
    expect(box(/Fade between pages/).disabled).toBe(true);
    fireEvent.click(box(/Leave out loading/));
    fireEvent.click(box(/Fade between pages/));
    expect(box(/Fade between pages/).checked).toBe(false);
    expect(box(/Leave out loading/).checked).toBe(true);

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: /This computer/ }));
    });
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('lets a studio voice be chosen when one is offered', async () => {
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ name: 'Daniel' }], addEventListener: vi.fn(), removeEventListener: vi.fn() }, configurable: true });
    await act(async () => {
      render(<DemoRecorder {...props} studioVoices={[{ id: 'nova', label: 'Nova (warm)' }]} />);
    });
    expect(screen.getByRole('combobox', { name: 'Studio voice' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Start recording' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
