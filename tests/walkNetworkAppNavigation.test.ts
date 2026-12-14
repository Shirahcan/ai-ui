import { describe, expect, it } from 'vitest';
import { isAppNavigation } from '../src/qa/walk/network';

/**
 * 2026-12-14 (messaging suite): `network offline` dropped Next's own router requests, so moving to a tab made Next
 * reload the whole page, and the reloaded page (still offline) drew an empty shell instead of its "could not load"
 * state. The app's navigation data is never dropped; the service's calls are.
 */
describe('isAppNavigation', () => {
  it('recognises a Next router request by its _rsc query or RSC header', () => {
    expect(isAppNavigation('/admin/cases/abc/notes?_rsc=1x2y')).toBe(true);
    expect(isAppNavigation('/admin/cases/abc/notes', { headers: { RSC: '1' } })).toBe(true);
    expect(isAppNavigation('/admin/cases/abc/notes', { headers: { 'Next-Router-State-Tree': '%5B%5D' } })).toBe(true);
  });

  it('never exempts a call to the service', () => {
    expect(isAppNavigation('/api/proxy/cases/abc/notes?page=1')).toBe(false);
    expect(isAppNavigation('/api/proxy/cases/abc/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' } })).toBe(false);
  });
});
