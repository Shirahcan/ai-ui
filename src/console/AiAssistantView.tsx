import { useState } from 'react';
import { useConsole, useConsoleResource } from './ConsoleContext';
import { Empty, LoadError, Loading, Pill, Section, Stat, Table, Td } from './primitives';
import { soundOf } from './vault/VoiceProfilesPanel';
import type { VaultVoiceProfile } from './vault/api';

interface AssistantRecord {
  key: string;
  product_name: string;
  display_name: string;
  voice_persona_key: string | null;
  /** The voice profile it speaks in (1.162); null = the product's own default. */
  speech_voice?: string | null;
  look?: { avatar_url?: string; greetings?: Record<string, string> };
  surfaces: { key: string; mode: 'conversation' | 'grounded' | 'silent'; label: string; description: string }[];
  identity: { audience: string | null; text: string; version: number; updated_at: string | null }[];
  status: string;
}

const MODE: Record<string, { tone: 'accent' | 'good' | 'muted'; words: string }> = {
  conversation: { tone: 'accent', words: 'Full voice' },
  grounded: { tone: 'good', words: 'Identity and knowledge; voice in its replies' },
  silent: { tone: 'muted', words: 'Nothing added' },
};

/**
 * The product's assistant as every surface runs it (1.42.0): its name, where it works and in which
 * mode, and which identity version each audience gets. Read-only: the identity and voice rows are
 * edited in Voice (key `identity` and the voice key), the surfaces come from the product's code.
 */
export function AiAssistantView() {
  const { data, error, loading, reload } = useConsoleResource<{ assistants?: AssistantRecord[] }>('assistants');
  // Profiles are admin-only: a console without the admin key never asks, and shows the voice without the picker.
  const { capabilities } = useConsole();
  const isAdmin = capabilities?.is_admin === true;
  const profiles = useConsoleResource<{ voice_profiles?: VaultVoiceProfile[] }>(isAdmin ? 'vault/voice-profiles' : null);

  if (loading && !data) return <Loading />;
  if (error && !data) return <LoadError error={error} onRetry={reload} />;

  const assistants = data?.assistants ?? [];
  if (assistants.length === 0) {
    return (
      <Section title="Assistant" description="One assistant for every place it works: the chat, builders, drafts.">
        <Empty>No assistant is published for this product yet. Run ai:assistant-sync on the product after setting AI_ASSISTANT.</Empty>
      </Section>
    );
  }

  return (
    <div className="space-y-6">
      {assistants.map((a) => (
        <Section
          key={a.key}
          title={a.display_name}
          description={`The assistant inside ${a.product_name}. Every surface below gets the same identity, knowledge and rules; each adds only its own skill.`}
        >
          <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Key" value={a.key} />
            <Stat label="Voice" value={a.voice_persona_key ?? 'none'} hint="Edited in Voice" />
            <Stat label="Surfaces" value={a.surfaces.length} />
            <Stat label="Status" value={a.status === 'active' ? 'Active' : 'Paused'} />
          </div>

          <SpeakingVoice
            assistant={a}
            profiles={(profiles.data?.voice_profiles ?? []).filter((p) => p.enabled)}
            canPick={isAdmin && profiles.data !== null}
            onSaved={reload}
          />

          <h3 className="mb-2 text-sm font-semibold">Who it is, per audience</h3>
          <Table head={['Audience', 'Version', 'Identity']} empty={a.identity.length === 0 ? <Empty>No identity published: every surface says only its product's name. Add rows with key "identity" in Voice.</Empty> : null}>
            {a.identity.map((row) => (
              <tr key={`${row.audience ?? '*'}-${row.version}`}>
                <Td>{row.audience ?? 'Everyone'}</Td>
                <Td>v{row.version}</Td>
                <Td className="whitespace-pre-line text-sm">{row.text}</Td>
              </tr>
            ))}
          </Table>

          <h3 className="mb-2 mt-6 text-sm font-semibold">Where it works</h3>
          <Table head={['Surface', 'Mode', 'What it does here']} empty={a.surfaces.length === 0 ? <Empty>No surfaces registered yet.</Empty> : null}>
            {a.surfaces.map((s) => (
              <tr key={s.key}>
                <Td>
                  <div className="font-medium">{s.label}</div>
                  <div className="text-xs text-[var(--ai-muted)]">{s.key}</div>
                </Td>
                <Td>
                  <Pill tone={MODE[s.mode]?.tone ?? 'muted'}>{MODE[s.mode]?.words ?? s.mode}</Pill>
                </Td>
                <Td className="text-sm">{s.description}</Td>
              </tr>
            ))}
          </Table>
        </Section>
      ))}
    </div>
  );
}

/**
 * The voice the assistant reads answers aloud in (1.162, owner 2026-12-19: "Porter should use a male voice while Mira
 * female"). A person may still pick another in the chat panel; this is the default everyone hears first.
 */
function SpeakingVoice({ assistant, profiles, canPick, onSaved }: {
  assistant: AssistantRecord;
  profiles: VaultVoiceProfile[];
  canPick: boolean;
  onSaved: () => void;
}) {
  const { request, notify } = useConsole();
  const [saving, setSaving] = useState(false);
  const current = assistant.speech_voice ?? '';
  const named = (p: VaultVoiceProfile) => `${p.label}${soundOf(p) ? `, ${soundOf(p)}` : ''}`;
  const currentProfile = profiles.find((p) => p.key === current);

  const save = async (voice: string) => {
    setSaving(true);
    try {
      await request('PUT', `assistants/${assistant.key}`, { body: { speech_voice: voice === '' ? null : voice } });
      notify({ title: `${assistant.display_name}'s voice saved`, description: 'The next answer read aloud uses it.' });
      onSaved();
    } catch {
      // The request itself reports the failure on the product's error surface.
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mb-6 max-w-md">
      <label htmlFor={`speaking-voice-${assistant.key}`} className="mb-1.5 block text-sm font-semibold">
        Speaking voice
      </label>
      {canPick ? (
        <select
          id={`speaking-voice-${assistant.key}`}
          value={current}
          disabled={saving}
          onChange={(e) => void save(e.target.value)}
          className="w-full rounded-xl border border-[var(--ai-border)] bg-[var(--ai-surface)] px-3 py-2 text-sm text-[var(--ai-fg)] outline-none focus:border-[var(--ai-accent)]"
        >
          <option value="">The product&apos;s default</option>
          {current !== '' && !currentProfile ? <option value={current}>{current} (switched off)</option> : null}
          {profiles.map((p) => (
            <option key={p.key} value={p.key}>
              {named(p)}
            </option>
          ))}
        </select>
      ) : (
        <div className="text-sm">{currentProfile ? named(currentProfile) : current || "The product's default"}</div>
      )}
      <p className="mt-1 text-xs text-[var(--ai-muted)]">
        Answers are read aloud in this voice. Anyone can choose another for themselves in the chat panel.
      </p>
    </div>
  );
}
