/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from '@/lib/supabase/server';
import { fetchAllRows } from '@/lib/supabase/fetchAllRows';
import { redirect } from 'next/navigation';
import { Nav } from '@/components/ui/Nav';
import { HostDashboard } from '@/components/blind/HostDashboard';
import { overrideAnswer } from './actions';

export default async function HostDashboardPage({
  params,
}: {
  params: Promise<{ blindId: string }>;
}) {
  const { blindId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  const { data: blind } = await supabase
    .from('blinds')
    .select(`
      id,
      name,
      status,
      nosing_enabled,
      host_id,
      samples (
        id,
        label,
        display_order,
        sample_reveals ( user_id, revealed_at )
      ),
      blind_members (
        user_id,
        role,
        profile:profiles!user_id (
          id,
          discord_username,
          discord_avatar_url
        )
      )
    `)
    .eq('id', blindId)
    .single();

  if (!blind || blind.host_id !== user.id) redirect('/dashboard');

  const samples = [...(blind.samples as any[])].sort((a: any, b: any) => a.display_order - b.display_order);
  const sampleIds = samples.map((s: any) => s.id as string);

  // For advent blinds, only show data for samples the host has personally revealed
  const { data: adventRow } = await supabase
    .from('advent_calendars')
    .select('id')
    .eq('blind_id', blindId)
    .maybeSingle();

  let visibleSampleIds = sampleIds;
  if (adventRow) {
    const { data: hostReveals } = sampleIds.length > 0
      ? await supabase
          .from('sample_reveals')
          .select('sample_id')
          .eq('user_id', user.id)
          .in('sample_id', sampleIds)
      : { data: [] };
    const hostRevealedSet = new Set((hostReveals ?? []).map((r: any) => r.sample_id as string));
    visibleSampleIds = sampleIds.filter(id => hostRevealedSet.has(id));
  }

  // Fetch attributes and questions for all samples (needed for full scoring)
  const { data: attributeRows } = sampleIds.length > 0
    ? await supabase.from('attributes').select('id, name, value, scoring_type, sample_id').in('sample_id', sampleIds)
    : { data: [] };

  const attrIds = (attributeRows ?? []).map((a: any) => a.id);

  const { data: questionRows } = attrIds.length > 0
    ? await supabase.from('questions').select('id, round, attribute_id').in('attribute_id', attrIds)
    : { data: [] };

  const qIds = (questionRows ?? []).map((q: any) => q.id);

  // Question IDs restricted to samples the host has revealed (used to gate fuzzy review and answerMap display)
  const attrSampleMap = Object.fromEntries((attributeRows ?? []).map((a: any) => [a.id, a.sample_id]));
  const visibleSampleSet = new Set(visibleSampleIds);
  const visibleQIds = (questionRows ?? [])
    .filter((q: any) => visibleSampleSet.has(attrSampleMap[q.attribute_id]))
    .map((q: any) => q.id as string);

  // All submitted answers across all samples — used server-side for accurate
  // live standings. Never pass this to the client: it includes guesses and
  // correct values for advent days the host hasn't revealed.
  // Paged: a whole advent calendar easily exceeds Supabase's 1000-row cap.
  const { data: allAnswers } = qIds.length > 0
    ? await fetchAllRows(() => supabase
        .from('answers')
        .select(`
          id, user_id, question_id, points_earned, fuzzy_flagged, host_approved, value,
          profile:profiles!user_id ( id, discord_username, discord_avatar_url ),
          question:questions!question_id (
            attribute:attributes!attribute_id ( name, value, sample_id )
          )
        `)
        .in('question_id', qIds)
        .not('submitted_at', 'is', null)
        .order('id'))
    : { data: [] };

  // Fuzzy review: only for samples the host has revealed
  const { data: fuzzyAnswers } = visibleQIds.length > 0
    ? await supabase
        .from('answers')
        .select(`
          id,
          value,
          host_approved,
          user_id,
          profile:profiles!user_id ( discord_username ),
          question:questions!question_id (
            round,
            attribute:attributes!attribute_id (
              name,
              value,
              sample:samples!sample_id ( label )
            )
          )
        `)
        .eq('fuzzy_flagged', true)
        .is('host_approved', null)
        .in('question_id', visibleQIds)
    : { data: [] };

  // Compute live standings using all answers
  const questionRoundMap = Object.fromEntries(
    (questionRows ?? []).map((q: any) => [q.id, q.round])
  );

  const scoreMap: Record<string, { profile: any; total: number; nose: number; taste: number; pending: number }> = {};
  for (const answer of (allAnswers ?? []) as any[]) {
    if (!scoreMap[answer.user_id]) {
      scoreMap[answer.user_id] = { profile: answer.profile, total: 0, nose: 0, taste: 0, pending: 0 };
    }
    const pts = answer.points_earned ?? 0;
    const round = questionRoundMap[answer.question_id];
    if (answer.fuzzy_flagged && answer.host_approved === null) {
      scoreMap[answer.user_id].pending++;
    } else {
      scoreMap[answer.user_id].total += pts;
      if (round === 'nose') scoreMap[answer.user_id].nose += pts;
      if (round === 'taste') scoreMap[answer.user_id].taste += pts;
    }
  }
  const ranked = Object.values(scoreMap).sort((a, b) => b.total - a.total);

  // Sample breakdown: only visible (host-revealed) samples to avoid leaking correct values
  const sampleBreakdowns = samples
    .filter((s: any) => visibleSampleSet.has(s.id))
    .map((s: any) => {
      const attrs = (attributeRows ?? []).filter((a: any) => a.sample_id === s.id);
      const attributes = attrs.map((attr: any) => {
        const q = (questionRows ?? []).find((q: any) => q.attribute_id === attr.id);
        return {
          questionId: q?.id ?? '',
          attrId: attr.id,
          name: attr.name,
          correctValue: attr.value,
          round: (q?.round ?? 'taste') as 'nose' | 'taste',
          scoringType: (attr.scoring_type ?? 'exact') as 'exact' | 'bracket' | 'none',
        };
      }).filter((a: any) => a.questionId);
      return { id: s.id, label: s.label, attributes };
    });

  // answerMap: only populate for visible questions to avoid leaking participant guesses for unrevealed days
  const visibleQIdSet = new Set(visibleQIds);
  const answerMap: Record<string, Record<string, { answerId: string; value: string | null; points: number | null; fuzzyPending: boolean; hostApproved: boolean | null }>> = {};
  for (const a of (allAnswers ?? []) as any[]) {
    if (!visibleQIdSet.has(a.question_id)) continue;
    if (!answerMap[a.user_id]) answerMap[a.user_id] = {};
    answerMap[a.user_id][a.question_id] = {
      answerId: a.id,
      value: a.value,
      points: a.points_earned,
      fuzzyPending: a.fuzzy_flagged && a.host_approved === null,
      hostApproved: a.host_approved,
    };
  }

  const players = ranked.map(r => ({ id: r.profile.id, discord_username: r.profile.discord_username }));

  return (
    <div className="min-h-screen">
      <Nav
        profile={profile}
        backHref={`/blinds/${blindId}`}
        backLabel="Lobby"
      />
      <HostDashboard
        blind={blind as any}
        fuzzyAnswers={fuzzyAnswers as any ?? []}
        ranked={ranked}
        currentUserId={user.id}
        sampleBreakdowns={sampleBreakdowns}
        answerMap={answerMap}
        players={players}
        onOverride={async (answerId, approved) => {
          'use server';
          await overrideAnswer(blindId, answerId, approved);
        }}
      />
    </div>
  );
}
