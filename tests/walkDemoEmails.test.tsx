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

  it('opens the email a show email step found, at once', async () => {
    const adapter = {
      demoEmails: vi.fn(async () => []),
      demoEmail: vi.fn(async () => ({ subject: 'Your request was approved', to: 'ada.demo@qa.portify.test', html: '<p>Approved</p>', text: null })),
    } as unknown as WalkAdapter;

    await act(async () => {
      render(<DemoEmails adapter={adapter} walkId="wd" pollMs={1000} openId="e7" onClose={() => undefined} />);
    });

    await waitFor(() => expect(screen.getByTitle('Your request was approved')).toBeTruthy());
    expect(adapter.demoEmail).toHaveBeenCalledWith('e7');
  });

  it('says why that email cannot be opened, even beside other mail, and opens it once it can', async () => {
    let refuse = true;
    const adapter = {
      demoEmails: vi.fn(async () => [{ id: 'e1', to: 'ada.demo@qa.portify.test', subject: 'Welcome', at: null }]),
      demoEmail: vi.fn(async () => {
        if (refuse) throw new Error('That email is not in your Test inbox.');
        return { subject: 'Your code', to: 'ada.demo@qa.portify.test', html: '<p>123456</p>', text: null };
      }),
    } as unknown as WalkAdapter;

    await act(async () => {
      render(<DemoEmails adapter={adapter} walkId="wd" pollMs={20} openId="e7" onClose={() => undefined} />);
    });

    await waitFor(() => expect(screen.getByText('Welcome')).toBeTruthy());
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('This email could not be opened: That email is not in your Test inbox.'));
    refuse = false;
    await waitFor(() => expect(screen.getByTitle('Your code')).toBeTruthy());
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('reload and show in a tab walk (2026-12-04)', () => {
  it('reload is the tab\'s step and show email is the server\'s', async () => {
    const { onServer } = await import('../src/qa/walk/types');
    const { runTabStep } = await import('../src/qa/walk/runner');
    const step = (verb: string) => ({ line: 1, verb, args: {}, engine: 'both' as const, raw: verb });

    expect(onServer(step('show'))).toBe(true);
    expect(onServer({ ...step('reload'), engine: 'tab' as const })).toBe(false);
    const out = await runTabStep({ ...step('reload'), engine: 'tab' as const }, { adapter: {} as WalkAdapter, walk: { saved: {} } as never, since: 0 });
    expect(out.status).toBe('passed');
  });
});
