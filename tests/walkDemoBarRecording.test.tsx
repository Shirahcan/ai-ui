import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DemoBar, demoBarShows, type DemoBarProps } from '../src/qa/walk/DemoBar';

const base: DemoBarProps = {
  title: 'The documents step',
  caption: { idx: 0, caption: 'Upload your passport', detail: null } as unknown as DemoBarProps['caption'],
  position: 1,
  total: 3,
  lookingBack: false,
  phase: 'waiting',
  missing: null,
  endedText: null,
  canBack: false,
  onBack: () => undefined,
  onNext: () => undefined,
  onPause: () => undefined,
  onStop: () => undefined,
  onSkip: () => undefined,
  onClose: () => undefined,
};

// Owner 2026-12-21: "When recording the video, the walk card should be completely hidden", "But should surface on
// issues/errors so termination is still possible", "a shortcut/hotkey that can be readily used to terminate".
describe('the demo card during a recording', () => {
  it('is not drawn while recording, and leaves only a marker with the phase', () => {
    const { container } = render(<DemoBar {...base} recording />);

    expect(screen.queryByText('Upload your passport')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(container.querySelector('[data-demo-bar-hidden][data-demo-phase="waiting"]')).not.toBeNull();
  });

  it('comes back on a step it could not take, with Skip and Stop', () => {
    const onStop = vi.fn();
    render(<DemoBar {...base} recording phase="missing" missing="I could not find the Upload button." onStop={onStop} />);

    expect(screen.getByText('I could not find the Upload button.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Skip this step' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(onStop).toHaveBeenCalledOnce();
  });

  it('Escape flips the default: shown while recording, hidden while not', () => {
    const { unmount } = render(<DemoBar {...base} recording toggled />);
    expect(screen.getByText('Upload your passport')).toBeTruthy();
    unmount();

    render(<DemoBar {...base} toggled />);
    expect(screen.queryByText('Upload your passport')).toBeNull();
    expect(demoBarShows({ phase: 'missing', toggled: true })).toBe(true);
  });

  it('always shows when nothing is recording, and names the Escape shortcut on Stop', () => {
    render(<DemoBar {...base} />);

    expect(screen.getByRole('button', { name: 'Stop' }).getAttribute('aria-keyshortcuts')).toBe('Escape Escape');
    expect(demoBarShows({ phase: 'ended', recording: true })).toBe(false);
    expect(demoBarShows({ phase: 'acting' })).toBe(true);
  });

  it('shows the end even when Escape had hidden the card, but keeps it out of a recording unless asked', () => {
    expect(demoBarShows({ phase: 'ended', toggled: true })).toBe(true);
    expect(demoBarShows({ phase: 'ended', recording: true, toggled: true })).toBe(true);
    expect(demoBarShows({ phase: 'ended', recording: true })).toBe(false);
  });
});
