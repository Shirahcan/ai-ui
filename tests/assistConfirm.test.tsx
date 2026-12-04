import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssistantMessageBody } from '../src/components/AssistantMessageBody';
import type { PanelMessage } from '../src/types';

afterEach(cleanup);

const message = {
  id: 'm1',
  role: 'assistant',
  text: 'Here is what I will do in this tab.',
  kind: 'assist_confirm',
  meta: {
    assist_id: 'a1',
    title: 'Ask for instalments',
    description: 'Asks for a plan, then takes you to payment.',
    changes: ['I am about to press **Request a plan**.'],
    yours: ['This takes a payment, so I leave **Go to payment** to you.'],
    inputs: [
      { name: 'case', label: 'Your case', value: 'case-9' },
      { name: 'note', label: 'A note', value: null },
    ],
  },
} as unknown as PanelMessage;

/** The "Do it for me" card (Portify plan porter-assist 06). */
describe('assist_confirm', () => {
  it('lists what it asks about and what the reader presses, asks for missing details, then starts', async () => {
    const onStartAssist = vi.fn(async () => undefined);
    render(<AssistantMessageBody message={message} handlers={{ onStartAssist }} />);

    expect(screen.getByText('Request a plan')).toBeTruthy();
    expect(screen.getByText('You press this yourself:')).toBeTruthy();
    expect(screen.getByText('Go to payment')).toBeTruthy();

    fireEvent.click(screen.getByText('Do it for me'));
    await waitFor(() => expect(screen.getByText(/I still need: A note/)).toBeTruthy());
    expect(onStartAssist).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('A note'), { target: { value: 'monthly please' } });
    fireEvent.click(screen.getByText('Do it for me'));
    await waitFor(() =>
      expect(onStartAssist).toHaveBeenCalledWith({ messageId: 'm1', assistId: 'a1', inputs: { case: 'case-9', note: 'monthly please' } }),
    );
    await waitFor(() => expect(screen.getByText(/Started\. I am doing it in this tab/)).toBeTruthy());
  });

  it('draws nothing but the prose when the product has no handler', () => {
    render(<AssistantMessageBody message={message} />);
    expect(screen.queryByText('Do it for me')).toBeNull();
    expect(screen.getByText('Here is what I will do in this tab.')).toBeTruthy();
  });
  it('offers to make a task when there is none, through its own handler', async () => {
    const onCraftAssist = vi.fn(async () => undefined);
    const onStartAssist = vi.fn(async () => undefined);
    const craft = { ...message, id: 'm2', meta: { craft_goal: 'set my availability', title: 'Make a task: set my availability' } } as unknown as PanelMessage;
    render(<AssistantMessageBody message={craft} handlers={{ onCraftAssist, onStartAssist }} />);
    fireEvent.click(screen.getByText('Make it'));
    await waitFor(() => expect(onCraftAssist).toHaveBeenCalledWith({ messageId: 'm2', goal: 'set my availability', audiences: [] }));
    expect(onStartAssist).not.toHaveBeenCalled();
  });
  it('says Write it when an admin authors a task for other people', async () => {
    const onCraftAssist = vi.fn(async () => undefined);
    const authoring = { ...message, id: 'm3', meta: { craft_goal: 'set up a booking page', title: 'New assist for consultants', craft_audiences: ['consultant'] } } as unknown as PanelMessage;
    render(<AssistantMessageBody message={authoring} handlers={{ onCraftAssist }} />);
    expect(screen.getByText(/stays a draft you review/)).toBeTruthy();
    fireEvent.click(screen.getByText('Write it'));
    await waitFor(() => expect(onCraftAssist).toHaveBeenCalledWith({ messageId: 'm3', goal: 'set up a booking page', audiences: ['consultant'] }));
  });
});
