/**
 * The tester's verdict on a flow run (Portify owner 2026-12-10): a scene the run never reached is not offered as
 * "Worked", and a yes/no question is answered with buttons, not a blank box.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FlowVerdictForm, isYesNo } from '../src/qa/walk/FlowVerdict';
import type { FlowVerdictBody } from '../src/qa/walk/types';

const scenes = [
  { id: 'talk', title: 'Cara talks', ux: ['Did you know where to start?', 'What did you expect to see first?'] },
  { id: 'portify', title: 'Pia writes', ux: [] },
  { id: 'closed', title: 'Rory finds it closed', ux: ['Was it clear why you can no longer write here?'] },
];

describe('the flow verdict form', () => {
  it('tells a yes/no question from an open one', () => {
    expect(isYesNo('Did you know where to start?')).toBe(true);
    expect(isYesNo('Was it clear which message your reply answers?')).toBe(true);
    expect(isYesNo('Could you tell the file had been sent?')).toBe(true);
    expect(isYesNo('What did you expect to see first?')).toBe(false);
  });

  it('offers no verdict and no questions for a scene the run never reached, and leaves it out of what it sends', async () => {
    const onSend = vi.fn(async (_: FlowVerdictBody) => 0);
    render(<FlowVerdictForm scenes={scenes} ran={['passed', 'failed', 'not_reached']} onSend={onSend} />);

    expect(screen.queryByRole('radiogroup', { name: 'Verdict for Rory finds it closed' })).toBeNull();
    expect(screen.queryByText('Was it clear why you can no longer write here?')).toBeNull();
    expect(screen.getByText(/stopped before this scene/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText('What went wrong in Pia writes'), { target: { value: 'It stopped' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send my verdict' }));
    await vi.waitFor(() => expect(onSend).toHaveBeenCalled());
    const body = onSend.mock.calls[0]![0];
    expect(body.scenes.map((s) => s.id)).toEqual(['talk', 'portify']);
    expect(body.verdict).toBe('failed');
  });

  it('answers a yes/no question with buttons and an optional line, and an open one with a box', async () => {
    const onSend = vi.fn(async (_: FlowVerdictBody) => 0);
    render(<FlowVerdictForm scenes={scenes} ran={['passed', 'passed', 'passed']} onSend={onSend} />);

    const group = screen.getByRole('radiogroup', { name: 'Did you know where to start?' });
    expect(group).toBeTruthy();
    fireEvent.click(screen.getAllByRole('radio', { name: 'No' })[0]!);
    fireEvent.change(screen.getByLabelText('Anything to add: Did you know where to start?'), { target: { value: 'I looked in Cases' } });
    fireEvent.change(screen.getByLabelText('What did you expect to see first?'), { target: { value: 'My consultant' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send my verdict' }));
    await vi.waitFor(() => expect(onSend).toHaveBeenCalled());
    expect(onSend.mock.calls[0]![0].ux).toEqual({
      'talk: Did you know where to start?': 'No: I looked in Cases',
      'talk: What did you expect to see first?': 'My consultant',
    });
  });
});
