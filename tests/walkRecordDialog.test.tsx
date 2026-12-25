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

  it('offers to leave out loading, off by default, only with the studio voice', async () => {
    Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [{ name: 'Daniel' }], addEventListener: vi.fn(), removeEventListener: vi.fn() }, configurable: true });
    await act(async () => {
      render(<DemoRecorder {...props} studioVoices={[{ id: 'nova', label: 'Nova (warm)' }]} />);
    });
    expect((screen.getByRole('checkbox', { name: /Leave out loading/ }) as HTMLInputElement).checked).toBe(false);

    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: /This computer/ }));
    });
    expect(screen.queryByRole('checkbox', { name: /Leave out loading/ })).toBeNull();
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
