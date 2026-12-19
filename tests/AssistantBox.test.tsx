import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssistantBox, AssistantNotice } from '../src/components/AssistantBox';
import { greetingFor, identityFromRecord, resetAssistantIdentityCache, useAssistantIdentity } from '../src/surface/useAssistantIdentity';

const THEME = { surface: '#ffffff', fg: '#0f172a', muted: '#64748b', border: '#e2e8f0', accent: '#4361EE', accentFg: '#ffffff' };

/**
 * 1.42.0: the base assistant on any screen. One shell, the chat panel's own composer, the product's
 * theme as values; the assistant's name is data from its record, never a different UI.
 */
describe('AssistantBox', () => {
  it('renders the slots around the shared composer, themed by values, with the product marker', () => {
    const onSend = vi.fn();
    const { container } = render(
      <AssistantBox
        theme={THEME}
        marker="creator-porter"
        label="Porter, the site builder"
        working={<p>Building the page</p>}
        notices={<AssistantNotice onDismiss={() => undefined}>Done: the hero is on the page.</AssistantNotice>}
        composer={{ value: 'make it blue', onChange: () => undefined, onSend, sendLabel: 'Build' }}
      />,
    );

    const box = container.querySelector('[data-assistant-box]') as HTMLElement;
    expect(box.hasAttribute('data-creator-porter')).toBe(true);
    expect(box.style.getPropertyValue('--ai-accent')).toBe('#4361EE');
    expect(screen.getByRole('region', { name: 'Porter, the site builder' })).toBeTruthy();
    expect(screen.getByText('Building the page')).toBeTruthy();
    expect(screen.getByText('Done: the hero is on the page.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Build' }));
    expect(onSend).toHaveBeenCalled();
  });

  it('a notice dismisses itself through its own button and warns in its own tone', () => {
    const dismiss = vi.fn();
    render(<AssistantNotice tone="warning" onDismiss={dismiss}>Check the contrast.</AssistantNotice>);
    expect(screen.getByRole('status').getAttribute('data-assistant-notice')).toBe('warning');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(dismiss).toHaveBeenCalledOnce();
  });
});

describe('useAssistantIdentity', () => {
  beforeEach(() => resetAssistantIdentityCache());

  const fallback = { key: 'porter', name: 'Porter', productName: 'Portify' };

  it('reads the record and keeps the fallback for what it lacks', () => {
    const id = identityFromRecord({ assistant: { key: 'porter', display_name: 'Porter', product_name: 'Portify',
      look: { avatar_url: '/p.png', greetings: { client: 'Hi, I can help with your case.', '*': 'Hi.' } },
      surfaces: [{ key: 'site_builder', mode: 'grounded', label: 'the site builder' }, { key: 9 }] } }, fallback);

    expect(id.fromService).toBe(true);
    expect(id.avatarUrl).toBe('/p.png');
    expect(id.surfaces).toEqual([{ key: 'site_builder', mode: 'grounded', label: 'the site builder', description: '' }]);
    expect(greetingFor(id, 'client')).toBe('Hi, I can help with your case.');
    expect(greetingFor(id, 'employer')).toBe('Hi.');
    expect(identityFromRecord('nonsense', fallback).name).toBe('Porter');
  });

  it('shows the fallback at once, the record after, and reads it once for every surface on the page', async () => {
    const load = vi.fn(() => Promise.resolve({ assistant: { key: 'porter', display_name: 'Porter (beta)', product_name: 'Portify' } }));
    function Name() {
      const id = useAssistantIdentity(load, fallback);

      return <span>{id.name}</span>;
    }
    render(<><Name /><Name /></>);
    expect(screen.getAllByText('Porter')).toHaveLength(2);
    await waitFor(() => expect(screen.getAllByText('Porter (beta)')).toHaveLength(2));
    expect(load).toHaveBeenCalledOnce();
  });

  it('a failed read keeps the fallback and never throws at the screen', async () => {
    const load = vi.fn(() => Promise.reject(new Error('down')));
    function Name() {
      return <span>{useAssistantIdentity(load, fallback).name}</span>;
    }
    await act(async () => {
      render(<Name />);
    });
    expect(screen.getByText('Porter')).toBeTruthy();
  });
});

describe('AiAssistantView', () => {
  it('shows a table empty message only when that table has no rows', async () => {
    const { AiConsoleProvider } = await import('../src/console/ConsoleContext');
    const { AiAssistantView } = await import('../src/console/AiAssistantView');
    const record = { key: 'porter', product_name: 'Portify', display_name: 'Porter', voice_persona_key: 'porter', status: 'active',
      surfaces: [{ key: 'site_builder', mode: 'grounded', label: 'the website builder', description: 'Pages.' }],
      identity: [{ audience: null, text: 'You are Porter.', version: 2, updated_at: null }] };
    const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const fetcher = vi.fn((url: string) => {
      const path = url.replace('/console/', '').split('?')[0];
      if (path === 'capabilities') return json({ product: 'portify', is_admin: false, can: {} });
      if (path === 'assistants') return json({ assistants: [record] });
      return json({});
    });
    render(<AiConsoleProvider baseUrl="/console" theme={THEME} fetcher={fetcher}><AiAssistantView /></AiConsoleProvider>);
    await waitFor(() => expect(screen.getByText('the website builder')).toBeTruthy());
    expect(screen.queryByText(/No identity published/)).toBeNull();
    expect(screen.queryByText(/No surfaces registered/)).toBeNull();
    // Not an admin console: the voice is shown, never picked, and the admin-only profiles are never asked for.
    expect(screen.getByText("The product's default")).toBeTruthy();
    expect(fetcher.mock.calls.some(([u]) => String(u).includes('voice-profiles'))).toBe(false);
  });

  it('says how a profile sounds in the words a person picks by', async () => {
    const { soundOf } = await import('../src/console/vault/VoiceProfilesPanel');
    expect(soundOf({ gender: 'female', accent: 'British' })).toBe('Female, British');
    expect(soundOf({ gender: 'neutral', accent: null })).toBe('');
    expect(soundOf({})).toBe('');
  });

  it('an admin picks the assistant\'s speaking voice from the enabled profiles (owner 2026-12-19)', async () => {
    const { AiConsoleProvider } = await import('../src/console/ConsoleContext');
    const { AiAssistantView } = await import('../src/console/AiAssistantView');
    const record = { key: 'porter', product_name: 'Portify', display_name: 'Porter', voice_persona_key: 'porter', status: 'active',
      speech_voice: null, surfaces: [], identity: [] };
    const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const fetcher = vi.fn((url: string, init?: RequestInit) => {
      const path = url.replace('/console/', '').split('?')[0];
      if (path === 'capabilities') return json({ product: 'portify', is_admin: true, can: {} });
      if (path === 'assistants') return json({ assistants: [record] });
      if (path === 'vault/voice-profiles') return json({ voice_profiles: [
        { key: 'voice_michael', label: 'Michael', gender: 'male', accent: 'American', voices: {}, enabled: true, configured: false, set_by: null, updated_at: null },
        { key: 'voice_off', label: 'Off', voices: {}, enabled: false, configured: true, set_by: null, updated_at: null },
      ] });
      if (path === 'assistants/porter' && init?.method === 'PUT') return json({ assistant: { ...record, speech_voice: 'voice_michael' } });
      return json({});
    });
    render(<AiConsoleProvider baseUrl="/console" theme={THEME} fetcher={fetcher}><AiAssistantView /></AiConsoleProvider>);

    const select = (await screen.findByLabelText('Speaking voice')) as HTMLSelectElement;
    await waitFor(() => expect([...select.options].map((o) => o.text)).toEqual(["The product's default", 'Michael, Male, American']));
    fireEvent.change(select, { target: { value: 'voice_michael' } });
    await waitFor(() => {
      const put = fetcher.mock.calls.find(([u, i]) => String(u).endsWith('/assistants/porter') && i?.method === 'PUT');
      expect(JSON.parse(String(put?.[1]?.body))).toEqual({ speech_voice: 'voice_michael' });
    });
  });
});
