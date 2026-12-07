'use client';

import * as React from 'react';

import { WorkModal } from './WorkModal';

/**
 * "Make a helper" from wherever an admin already is (a person's profile, a support ticket; Portify disposable helpers
 * 06c, shared 2026-12-07): asks what the person is stuck on and hands it to the product, which asks its assistant
 * (Portify: Porter chat, operation `craft_helper`). Nothing is made until the admin confirms the assistant's card.
 */
export interface CraftHelperDialogProps {
  person: { name: string };
  open: boolean;
  onClose: () => void;
  /** The admin's words about what the person is stuck on; the product asks its assistant with them. */
  onSubmit: (problem: string) => void;
  /** The assistant's name, as the product calls it. */
  assistantName?: string;
}

export function CraftHelperDialog({ person, open, onClose, onSubmit, assistantName = 'Porter' }: CraftHelperDialogProps): React.JSX.Element | null {
  const [problem, setProblem] = React.useState('');
  const ready = problem.trim().length >= 10;

  if (!open) return null;

  const send = () => {
    if (!ready) return;
    onSubmit(problem.trim());
    setProblem('');
    onClose();
  };

  return (
    <WorkModal title={`Make a helper for ${person.name}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-slate-600">
          {assistantName} makes a one-off page that fixes it as them, under their own permissions, tests it as them, and
          shows it to you to send. Nothing reaches them before you send it.
        </p>
        <label className="block space-y-1.5">
          <span className="font-medium text-slate-700">What are they stuck on?</span>
          <textarea
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]"
            rows={3}
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
            placeholder="e.g. She cannot change her city on her profile page."
          />
        </label>
        <button
          type="button"
          disabled={!ready}
          onClick={send}
          className="whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-2 font-medium text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] focus-visible:ring-offset-2 disabled:opacity-50"
        >
          Ask {assistantName} to make it
        </button>
      </div>
    </WorkModal>
  );
}
