/* eslint-disable @typescript-eslint/no-explicit-any */
'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

// Loads the answer's exact-match points and checks the caller may review it.
// Advent hosts also taste, so they can only review answers on samples they've
// revealed themselves — otherwise the review would spoil that day.
async function loadReviewableAnswer(blindId: string, answerId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { data: answer } = await supabase
    .from('answers')
    .select(`question:questions!question_id ( attribute:attributes!attribute_id ( brackets, sample:samples!sample_id ( id, blind_id ) ) )`)
    .eq('id', answerId)
    .single();

  const attribute = (answer?.question as any)?.attribute;
  const sample = attribute?.sample;
  if (!sample || sample.blind_id !== blindId) throw new Error('Answer not found');

  const { data: advent } = await supabase
    .from('advent_calendars')
    .select('id')
    .eq('blind_id', blindId)
    .maybeSingle();

  if (advent) {
    const { data: reveal } = await supabase
      .from('sample_reveals')
      .select('id')
      .eq('sample_id', sample.id)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!reveal) throw new Error('Reveal this sample yourself before reviewing its answers');
  }

  // Exact points are stored in brackets[0].points, default 3
  const brackets = attribute.brackets;
  const exactPts = Array.isArray(brackets) && brackets.length > 0 ? (brackets[0].points ?? 3) : 3;

  return { supabase, exactPts };
}

export async function reviewFuzzyAnswer(blindId: string, answerId: string, approved: boolean) {
  const { supabase, exactPts } = await loadReviewableAnswer(blindId, answerId);

  await supabase
    .from('answers')
    .update({
      host_approved: approved,
      points_earned: approved ? exactPts : 0,
    })
    .eq('id', answerId);

  revalidatePath(`/blinds/${blindId}/host`);
  revalidatePath('/stats');
}

export async function overrideAnswer(blindId: string, answerId: string, approved: boolean) {
  const { supabase, exactPts } = await loadReviewableAnswer(blindId, answerId);

  await supabase
    .from('answers')
    .update({
      host_approved: approved ? true : null,
      points_earned: approved ? exactPts : 0,
    })
    .eq('id', answerId);

  revalidatePath(`/blinds/${blindId}/host`);
  revalidatePath('/stats');
}

export async function completeBlind(blindId: string): Promise<{ redirectTo: string }> {
  const supabase = await createClient();

  await supabase
    .from('blinds')
    .update({ status: 'complete' })
    .eq('id', blindId);

  revalidatePath('/stats');
  return { redirectTo: `/blinds/${blindId}/leaderboard` };
}
