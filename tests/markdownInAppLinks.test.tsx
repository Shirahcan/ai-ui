import React from 'react';
import ReactMarkdown from 'react-markdown';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { assistantMarkdownComponents, isInAppPath, setAssistantNavigator } from '../src/markdown';

const answer = (md: string) => render(<ReactMarkdown components={assistantMarkdownComponents()}>{md}</ReactMarkdown>);

describe('in-app links in an answer go through the product router (Portify owner 2026-12-16)', () => {
  afterEach(() => setAssistantNavigator(null));

  it('moves a plain click on an app path through the registered router', () => {
    const push = vi.fn();
    setAssistantNavigator(push);
    answer('Open [the flow](/admin/qa/flows?flow=x).');
    const link = screen.getByRole('link', { name: 'the flow' });
    const allowed = fireEvent.click(link);
    expect(push).toHaveBeenCalledWith('/admin/qa/flows?flow=x');
    expect(allowed).toBe(false);
  });

  it('leaves new-tab clicks, other sites and an unset router alone', () => {
    const push = vi.fn();
    setAssistantNavigator(push);
    answer('[here](/admin/cases/1) and [there](https://example.com)');
    fireEvent.click(screen.getByRole('link', { name: 'here' }), { ctrlKey: true });
    fireEvent.click(screen.getByRole('link', { name: 'there' }));
    expect(push).not.toHaveBeenCalled();

    setAssistantNavigator(null);
    fireEvent.click(screen.getByRole('link', { name: 'here' }));
    expect(push).not.toHaveBeenCalled();
  });

  it('knows an app path from another site', () => {
    expect(isInAppPath('/admin/qa')).toBe(true);
    expect(isInAppPath('//evil.example')).toBe(false);
    expect(isInAppPath('https://example.com')).toBe(false);
    expect(isInAppPath('#top')).toBe(false);
  });
});
