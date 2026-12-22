import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installCapture } from '../src/qa/walk/capture';
import { setNetwork } from '../src/qa/walk/network';

/**
 * A cancelled upload still arrived under `network slow`: the tool holds a request on a timer, and the browser's own
 * abort does nothing to a request it was not given yet (Portify, 2026-12-22).
 */
const sent = vi.fn();
XMLHttpRequest.prototype.send = function () {
  sent();
};
installCapture('w-slow-abort');

const upload = () => {
  const xhr = new XMLHttpRequest();
  const events: string[] = [];
  ['abort', 'loadend'].forEach((type) => xhr.addEventListener(type, () => events.push(type)));
  xhr.open('POST', '/api/documents');
  xhr.send('file');
  return { xhr, events };
};

beforeEach(() => {
  vi.useFakeTimers();
  sent.mockClear();
  setNetwork({ mode: 'slow', ms: 12000 });
});

afterEach(() => {
  setNetwork({ mode: 'normal' });
  vi.useRealTimers();
});

it('a request cancelled while it is held is never sent, and ends as a cancelled one', () => {
  const { xhr, events } = upload();
  vi.advanceTimersByTime(1000);
  xhr.abort();
  vi.advanceTimersByTime(60000);
  expect(sent).not.toHaveBeenCalled();
  expect(events).toEqual(['abort', 'loadend']);
});

it('a held request nobody cancels still goes out after the wait', () => {
  upload();
  vi.advanceTimersByTime(11999);
  expect(sent).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(sent).toHaveBeenCalledTimes(1);
});

it('a request already sent is cancelled by the browser as before', () => {
  setNetwork({ mode: 'normal' });
  const { xhr } = upload();
  expect(sent).toHaveBeenCalledTimes(1);
  expect(() => xhr.abort()).not.toThrow();
});
