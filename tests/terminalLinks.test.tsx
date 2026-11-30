import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { linked } from '../src/terminal/TerminalLines';

/**
 * A web address in a console line is a link (2026-12-01: an operation that made a test document returned its download
 * link as plain text the tester had to copy out of the console).
 */
describe('linked', () => {
  it('draws each address as a link that opens in a new tab and keeps the sentence around it', () => {
    render(<p>{linked('Made a test passport. Download it (the link works for a day): https://api.example.test/qa/test-documents/a.jpg?expires=1&signature=ab.')}</p>);

    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('https://api.example.test/qa/test-documents/a.jpg?expires=1&signature=ab');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText(/Made a test passport/).textContent).toMatch(/signature=ab\.$/);
  });

  it('draws [Label](url) as a button and never shows the address', () => {
    render(<p>{linked('Made a test passport for Lina. [Download](https://api.example.test/d?s=1) [Preview](https://api.example.test/p?s=2)')}</p>);

    const download = screen.getByRole('link', { name: 'Download' });
    expect(download.getAttribute('href')).toBe('https://api.example.test/d?s=1');
    expect(screen.getByRole('link', { name: 'Preview' }).getAttribute('href')).toBe('https://api.example.test/p?s=2');
    expect(screen.queryByText(/api\.example\.test/)).toBeNull();
  });

  it('leaves a line with no address as it was', () => {
    render(<p>{linked('Moved 12 dates on the case.')}</p>);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Moved 12 dates on the case.')).toBeTruthy();
  });
});
