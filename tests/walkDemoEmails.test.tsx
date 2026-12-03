import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemoEmails } from '../src/qa/walk/DemoEmails';
import type { WalkAdapter } from '../src/qa/walk/types';

afterEach(() => cleanup());

/** A demo run's Emails panel (Portify plan porter-walkthrough-demos 06b). */
describe('DemoEmails', () => {
  it('lists the run\'s mail as it arrives and opens one in a frame with no scripts', async () => {
    let calls = 0;
    const adapter = {
      demoEmails: vi.fn(async () => (++calls === 1 ? [] : [{ id: 'e1', to: 'ada.demo@qa.portify.test', subject: 'Your payment was received', at: '2026-12-03T10:00:00Z' }])),
      demoEmail: vi.fn(async () => ({ subject: 'Your payment was received', to: 'ada.demo@qa.portify.test', html: '<p>Thanks</p><script>alert(1)</script>', text: null })),
    } as unknown as WalkAdapter;

    await act(async () => {
      render(<DemoEmails adapter={adapter} walkId="wd" pollMs={20} onClose={() => undefined} />);
    });
    expect(screen.getByText(/No email yet/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText('Your payment was received')).toBeTruthy());
    expect(adapter.demoEmails).toHaveBeenCalledWith('wd');

    fireEvent.click(screen.getByText('Your payment was received'));
    await waitFor(() => expect(screen.getByTitle('Your payment was received')).toBeTruthy());
    const frame = screen.getByTitle('Your payment was received') as HTMLIFrameElement;
    expect(frame.getAttribute('sandbox')).toBe('');
    expect(frame.getAttribute('srcdoc')).toContain('<p>Thanks</p>');
  });
});
