'use client';

import { useActionState } from 'react';
import { redeemInvite } from './actions';

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(redeemInvite.bind(null, token), { error: null });

  return (
    <form action={action}>
      <button
        type="submit"
        disabled={pending}
        className="bg-amber hover:bg-amber/80 disabled:opacity-60 disabled:cursor-wait text-black font-semibold px-6 py-3 rounded-lg transition-colors"
      >
        {pending ? 'Joining…' : 'Accept invitation →'}
      </button>
      {state.error && <p className="text-sm text-red-400 mt-4">{state.error}</p>}
    </form>
  );
}
