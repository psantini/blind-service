'use client';

import { useState, useTransition } from 'react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { createBlind } from '@/app/blinds/new/actions';

interface GuildOption {
  id: string;
  name: string;
}

function Toggle({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      onClick={onChange}
      className={`relative w-11 h-6 rounded-full transition-colors focus:outline-none ${
        enabled ? 'bg-amber' : 'bg-[#C8BFB0]'
      }`}
      role="switch"
      aria-checked={enabled}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 bg-parchment rounded-full shadow transition-transform ${
          enabled ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function NewBlindForm({ guilds }: { guilds: GuildOption[] }) {
  const [nosingEnabled, setNosingEnabled] = useState(false);
  const [roundOrder, setRoundOrder] = useState<'interleaved' | 'all_nose_first'>('interleaved');
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState('');
  // A single group is preselected; with several the user must choose one
  const [groupId, setGroupId] = useState(guilds.length === 1 ? guilds[0]!.id : '');

  const missing = [
    !name.trim() && 'a name',
    !groupId && guilds.length > 0 && 'a group',
  ].filter(Boolean);
  const canSubmit = !isPending && missing.length === 0 && guilds.length > 0;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit) return;
    const form = e.currentTarget;
    const formData = new FormData(form);
    formData.set('nosing_enabled', String(nosingEnabled));
    formData.set('round_order', nosingEnabled ? roundOrder : 'interleaved');
    startTransition(() => createBlind(formData));
  }

  return (
    <form onSubmit={handleSubmit} className="bg-cream rounded-xl p-6 space-y-6" style={{ border: '0.5px solid #E5DDD0' }}>
      <div>
        <label className="block text-sm font-medium text-[#0D0D0D] mb-1.5">
          Blind name
        </label>
        <Input
          name="name"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="e.g. Spring Blind #3"
          required
          autoFocus
        />
      </div>

      <div className="flex items-center justify-between py-1">
        <div>
          <p className="text-sm font-medium text-[#0D0D0D]">Nosing round</p>
          <p className="text-xs text-[#666] mt-0.5">Add a separate round for nosing before tasting</p>
        </div>
        <Toggle enabled={nosingEnabled} onChange={() => setNosingEnabled(v => !v)} />
      </div>

      {nosingEnabled && (
        <div className="space-y-2 pl-1">
          <p className="text-xs font-medium text-[#666] uppercase tracking-wider">Round order</p>
          {(
            [
              { value: 'interleaved', label: 'Interleaved', description: 'Nose + taste each sample before moving on' },
              { value: 'all_nose_first', label: 'All nose first', description: 'Complete nosing for every sample, then taste' },
            ] as const
          ).map(option => (
            <button
              key={option.value}
              type="button"
              onClick={() => setRoundOrder(option.value)}
              className={`w-full text-left px-4 py-3 rounded-lg border transition-colors ${
                roundOrder === option.value
                  ? 'border-amber bg-amber/10 text-[#0D0D0D]'
                  : 'border-[#E5DDD0] bg-[#EDE7D5] text-[#666] hover:border-[#C9B99A]'
              }`}
            >
              <p className="text-sm font-medium">{option.label}</p>
              <p className="text-xs mt-0.5 text-[#666]">{option.description}</p>
            </button>
          ))}
        </div>
      )}

      {guilds.length === 1 ? (
        <input type="hidden" name="group_id" value={guilds[0]!.id} />
      ) : guilds.length > 1 ? (
        <div>
          <label className="block text-sm font-medium text-[#0D0D0D] mb-1.5">Group scope</label>
          <select
            name="group_id"
            value={groupId}
            onChange={e => setGroupId(e.target.value)}
            required
            className="w-full rounded-lg border border-[#E5DDD0] bg-[#EDE7D5] text-[#0D0D0D] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-amber"
          >
            <option value="" disabled>Select a group…</option>
            {guilds.map(g => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </div>
      ) : (
        <p className="text-sm text-red-400">
          You need to be in a group to create a blind. Ask a group admin for an invite link.
        </p>
      )}

      <div className="flex items-center justify-end gap-3 pt-2">
        {guilds.length > 0 && missing.length > 0 && (
          <p className="text-xs text-[#666]">Add {missing.join(' and ')} to continue</p>
        )}
        <Button type="submit" disabled={!canSubmit}>
          {isPending ? 'Creating...' : 'Create blind →'}
        </Button>
      </div>
    </form>
  );
}
