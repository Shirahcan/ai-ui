import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SameFileNote } from '../src/documents';

afterEach(cleanup);

const said = () => screen.getByRole('note').textContent;

describe('SameFileNote', () => {
  it('draws nothing for a file with no twin', () => {
    const { container } = render(<SameFileNote places={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('names the other place, and whose list it is on when that is another list', () => {
    render(<SameFileNote places={[{ label: 'Bank statement' }, { label: 'Proof of funds', list: 'Documents for Sam' }]} />);
    expect(said()).toBe('The same file is also under “Bank statement” and “Proof of funds” (Documents for Sam). That is fine if it answers both.');
  });

  it('says a file sent twice to one place is there more than once, and still names the others', () => {
    render(<SameFileNote places={[{ label: 'Payslips', here: true }, { label: 'Income' }]} />);
    expect(screen.getByText('This file is here more than once. You can remove the extra one.')).toBeTruthy();
    expect(screen.getByText(/also under “Income”/)).toBeTruthy();
    expect(said()).not.toContain('Payslips');
  });

  it('names a place once and counts a long list', () => {
    render(<SameFileNote places={['A', 'A', 'B', 'C', 'D', 'E'].map((label) => ({ label }))} />);
    expect(said()).toContain('“A”, “B”, “C” and 2 more.');
  });

  it('names the file when it is not drawn under it', () => {
    render(<SameFileNote fileName="bank.pdf" places={[{ label: 'Bank statement', here: true }, { label: 'Funds' }]} />);
    expect(screen.getByText('“bank.pdf” is here more than once. You can remove the extra one.')).toBeTruthy();
    expect(screen.getByText('“bank.pdf” is also under “Funds”. That is fine if it answers both.')).toBeTruthy();
  });

  it('takes the product’s own words', () => {
    render(<SameFileNote places={[{ label: 'CV' }]} labels={{ also: (where) => `Aussi sous ${where}.` }} />);
    expect(said()).toBe('Aussi sous “CV”.');
  });
});
