import { expect, it } from 'vitest';
import { waitFor } from '../src/qa/walk/actions';

it('wait_for text finds the words of an email framed on the page, also when it is drawn a moment later', async () => {
  document.body.innerHTML = '<main><h2>What Yemi gets</h2><iframe title="The email"></iframe></main>';
  const frame = document.querySelector('iframe')!;
  setTimeout(() => (frame.contentDocument!.body.innerHTML = '<p>Send the document to us again.</p>'), 300);
  expect((await waitFor(['text', 'send the document to us again'], 2000)).status).toBe('passed');
  const missed = await waitFor(['text', 'we said no'], 1000);
  expect(missed.status).toBe('failed');
  // Only words: a button inside an email is a picture of one, never something to press.
  frame.contentDocument!.body.innerHTML = '<button>Open your case</button>';
  expect((await waitFor(['button', 'Open your case'], 1000)).status).toBe('failed');
});
