import { afterEach, describe, expect, it } from 'vitest';
import { readFirstPerson } from '../src/qa/walk/checks';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('expect first_person', () => {
  it('never reads the walk\'s own banner as the assistant speaking (byo.money, 2026-12-14)', () => {
    document.body.innerHTML = `
      <div data-walk-overlay data-porter-chrome>Porter is walking: the brief gives the same figures · Step 18 of 22</div>
      <div role="dialog" aria-label="Porter"><p>You have collected $2,500 and $1,000 is payable now.</p></div>`;

    const reading = readFirstPerson(null);

    expect(reading.holds).toBe(true);
  });

  it('skips a walk overlay nested inside the assistant panel, and still reads the rest of it', () => {
    document.body.innerHTML = `
      <div role="dialog" aria-label="Porter">
        <span data-walk-overlay>Porter is walking: step 3</span>
        <p>I have checked your case.</p>
      </div>`;

    expect(readFirstPerson(null).holds).toBe(true);
  });

  it('still catches the assistant naming itself in its own panel', () => {
    document.body.innerHTML = `<div role="dialog" aria-label="Porter"><p>Porter will send it tomorrow.</p></div>`;

    const reading = readFirstPerson(null);

    expect(reading.holds).toBe(false);
    expect(reading.evidence).toEqual({ slips: ['Porter will'] });
  });

  it('says it cannot check when the only panel is closed and still mounted: nobody sees its words (2026-12-23)', () => {
    document.body.innerHTML = `<div role="region" aria-label="Porter console" aria-hidden="true" inert><p>I have checked it.</p></div>`;

    expect(readFirstPerson(null).holds).toBeNull();
  });

  it('says it cannot check when the only chrome is a holder with its console closed inside (2026-12-23)', () => {
    document.body.innerHTML = `<div data-porter-chrome=""><aside aria-hidden="true" inert=""><p>Porter will check it.</p></aside></div>`;

    expect(readFirstPerson(null).holds).toBeNull();
  });

  it('says it cannot check when only the walk banner is on the page', () => {
    document.body.innerHTML = `<div data-walk-overlay data-porter-chrome>Porter is walking: step 1</div>`;

    expect(readFirstPerson(null).holds).toBeNull();
  });
});
