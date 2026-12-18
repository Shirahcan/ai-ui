import { afterEach, describe, expect, it } from 'vitest';
import { formTrouble } from '../src/qa/walk/expect';

/**
 * 2026-12-18: the sign-up walk failed "The page sent no POST /api/auth/register" one run in two, and nothing on record
 * said why. When a request the walk expected never went, the failure now carries what the forms show.
 */
afterEach(() => {
  document.body.innerHTML = '';
});

describe('formTrouble', () => {
  it('names the refusal under a field, the field marked invalid, and the fields left empty', () => {
    document.body.innerHTML =
      '<form><label for="n">Full Name</label><input id="n" aria-invalid="true" />' +
      '<p class="text-sm text-red-600">Full name is required</p>' +
      '<label for="e">Email</label><input id="e" type="email" value="sana@qa.portify.test" />' +
      '<button type="submit">Create account</button></form>';

    const t = formTrouble();

    expect(t.form_says).toEqual(['Full name is required']);
    expect(t.invalid_fields).toEqual(['Full Name']);
    expect(t.empty_fields).toEqual(['Full Name']);
  });

  it('says nothing when the forms show nothing wrong', () => {
    document.body.innerHTML = '<form><label for="n">Full Name</label><input id="n" value="Sana" /></form>';
    expect(formTrouble()).toEqual({});
  });
});
