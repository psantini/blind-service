'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { redirect } from 'next/navigation';

export async function redeemInvite(
  token: string,
  // useActionState passes the previous state; not needed here
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _prevState: { error: string | null },
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const adminClient = createAdminClient();

  const { data: invite } = await adminClient
    .from('group_invites')
    .select('id, group_id, max_uses, use_count, expires_at')
    .eq('token', token)
    .single();

  if (!invite) return { error: 'This invite link is invalid.' };

  // Already a member (e.g. a repeat click) — don't count another use, and
  // don't block them if the invite has since filled up or expired
  const { data: existing } = await adminClient
    .from('group_members')
    .select('group_id')
    .eq('group_id', invite.group_id)
    .eq('user_id', user.id)
    .maybeSingle();

  if (existing) redirect('/dashboard');

  if (new Date(invite.expires_at) < new Date()) return { error: 'This invite link has expired.' };
  if (invite.max_uses !== null && invite.use_count >= invite.max_uses) {
    return { error: 'This invite link has reached its maximum uses.' };
  }

  // ignoreDuplicates returns only rows actually inserted, so a concurrent
  // duplicate click comes back empty and isn't counted
  const { data: inserted, error: memberError } = await adminClient
    .from('group_members')
    .upsert(
      { group_id: invite.group_id, user_id: user.id },
      { onConflict: 'group_id,user_id', ignoreDuplicates: true }
    )
    .select('group_id');

  if (memberError) {
    console.error('redeemInvite: failed to add group member', memberError);
    return { error: 'Something went wrong joining the group. Please try again.' };
  }

  if (inserted && inserted.length > 0) {
    const { error: countError } = await adminClient
      .from('group_invites')
      .update({ use_count: invite.use_count + 1 })
      .eq('id', invite.id);
    // The user has joined; a failed counter update shouldn't block them
    if (countError) console.error('redeemInvite: failed to update use_count', countError);
  }

  redirect('/dashboard');
}
