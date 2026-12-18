import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GuidedCard } from '../src/qa/walk/GuidedCard';
import type { Walk, WalkAdapter } from '../src/qa/walk/types';

/** A flow walked by hand, scene by scene (Portify owner 2026-12-18). */
const scenes = [
  { id: 'upload', title: 'Ana puts her passport in its slot', do: ['Press Upload'], see: ['The row shows the file'], ux: ['Was the row clear?'] },
  { id: 'approve', title: 'Her consultant approves it', do: [], see: ['It says approved'], ux: [], handover: 'Now her consultant reviews it.' },
];

function story(at: number): Walk {
  return {
    id: 'w-story', unit_key: 'flow:client.upload-your-passport', engine: 'tab', status: 'guided', cursor: at === 0 ? 5 : 8,
    steps: [], acting_as: 'ana@example.com', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    guided: { title: 'Upload your passport', where: [], do: scenes[at]!.do, expect: scenes[at]!.see, files: [], scenes, scene_index: at },
  };
}

beforeEach(() => {
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function adapterWith(extra: Partial<WalkAdapter>): WalkAdapter {
  return {
    live: vi.fn(), record: vi.fn(), stop: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
    specimen: vi.fn(), finishGuided: vi.fn(), ...extra,
  };
}

describe('GuidedCard, a story walked scene by scene', () => {
  it('shows the scene it is on and sends this scene\'s verdict with its UX answer on Next scene', async () => {
    const guidedNextScene = vi.fn(async () => story(1));
    await act(async () => {
      render(<GuidedCard walk={story(0)} adapter={adapterWith({ guidedNextScene })} title="Upload your passport" onEnded={vi.fn()} />);
    });

    expect(screen.getByText('Scene 1 of 2: Ana puts her passport in its slot')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Finish' })).toBeNull();
    const next = screen.getByRole('button', { name: 'Next scene' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Something was wrong' }));
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('What happened (needed)'), { target: { value: 'No row appeared' } });
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    await act(async () => {
      fireEvent.click(next);
    });

    expect(guidedNextScene).toHaveBeenCalledWith('w-story', { verdict: 'failed', note: 'No row appeared', ux: { 'Was the row clear?': 'No' } });
  });

  it('asks for the story\'s verdict on the last scene and ends with it', async () => {
    const ended = { ...story(1), status: 'failed' as const };
    const finishGuidedFlow = vi.fn(async () => ({ walk: ended, finding_ids: ['f-1'] }));
    const onEnded = vi.fn();
    await act(async () => {
      render(<GuidedCard walk={story(1)} adapter={adapterWith({ finishGuidedFlow })} title="Upload your passport" onEnded={onEnded} />);
    });

    expect(screen.getByText('Now her consultant reviews it.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'It worked' }));
    const finish = screen.getByRole('button', { name: 'Finish the story' }) as HTMLButtonElement;
    expect(finish.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'It did not hold together' }));
    expect(finish.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('What did not hold together (needed)'), { target: { value: 'Ana was never told' } });
    await act(async () => {
      fireEvent.click(finish);
    });

    expect(finishGuidedFlow).toHaveBeenCalledWith('w-story', { story: 'failed', story_note: 'Ana was never told', verdict: 'passed', note: null, ux: {} });
    expect(onEnded).toHaveBeenCalledWith(ended, 'f-1');
  });

  it('stops the story at any scene, after a confirm', async () => {
    const finishGuidedFlow = vi.fn(async () => ({ walk: { ...story(0), status: 'stopped' as const }, finding_ids: [] }));
    await act(async () => {
      render(<GuidedCard walk={story(0)} adapter={adapterWith({ finishGuidedFlow })} title="Upload your passport" onEnded={vi.fn()} />);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Stop the story' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Yes, stop and clean up' }));
    });
    expect(finishGuidedFlow).toHaveBeenCalledWith('w-story', { story: 'abandon' });
  });
});
