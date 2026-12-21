/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { Nav } from '@/components/ui/Nav';
import { QuestionSheet } from '@/components/tasting/QuestionSheet';
import { RevealCard } from '@/components/blind/RevealCard';
import { SampleProgressSummary } from '@/components/tasting/SampleProgressGrid';

export default async function TastingPage({
  params,
}: {
  params: Promise<{ blindId: string; sampleId: string }>;
}) {
  const { blindId, sampleId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/');

  // Independent lookups run together — this page also re-renders inside the
  // submit response, so every sequential round trip adds to submit latency
  const [
    { data: profile },
    { data: blind },
    { data: allSamples },
    { data: sample },
    { data: reveal },
    { data: sampleAttributes },
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single(),
    supabase
      .from('blinds')
      .select('id, name, nosing_enabled, status, round_order')
      .eq('id', blindId)
      .single(),
    supabase
      .from('samples')
      .select('id, label, display_order')
      .eq('blind_id', blindId)
      .order('display_order'),
    supabase
      .from('samples')
      .select('id, label, display_order, bottle_image_url')
      .eq('id', sampleId)
      .single(),
    supabase
      .from('sample_reveals')
      .select('id, revealed_at')
      .eq('sample_id', sampleId)
      .eq('user_id', user.id)
      .single(),
    supabase
      .from('attributes')
      .select('id, name, value, input_type, scoring_type, brackets')
      .eq('sample_id', sampleId),
  ]);

  if (!blind) redirect('/dashboard');
  if (!sample) redirect(`/blinds/${blindId}`);

  const hasRevealed = !!reveal;

  const sampleIdList = allSamples?.map(s => s.id) ?? [];
  const attrIds = sampleAttributes?.map(a => a.id) ?? [];

  const [{ data: allReveals }, { data: allNosings }, { data: rawQuestions }] = await Promise.all([
    supabase
      .from('sample_reveals')
      .select('sample_id')
      .eq('user_id', user.id)
      .in('sample_id', sampleIdList),
    // Nosing submissions for progress bar and phase detection
    blind.nosing_enabled && sampleIdList.length > 0
      ? supabase
          .from('sample_nosing_submissions')
          .select('sample_id')
          .eq('user_id', user.id)
          .in('sample_id', sampleIdList)
      : Promise.resolve({ data: [] as Array<{ sample_id: string }> }),
    attrIds.length > 0
      ? supabase
          .from('questions')
          .select('id, round, attribute_id')
          .in('attribute_id', attrIds)
      : Promise.resolve({ data: [] as Array<{ id: string; round: string; attribute_id: string }> }),
  ]);

  const revealedSampleIds = new Set((allReveals ?? []).map(r => r.sample_id));
  const nosedSampleIds = new Set((allNosings ?? []).map(n => n.sample_id));
  const hasNosed = nosedSampleIds.has(sampleId);

  const sortedSamples = [...(allSamples ?? [])]
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
    .map(s => ({ ...s, display_order: s.display_order ?? 0 }));

  if (hasRevealed) {
    const attributes = sampleAttributes ?? [];
    const questions = (rawQuestions ?? [])
      .map(q => {
        const attr = attributes.find(a => a.id === q.attribute_id);
        return {
          id: q.id,
          round: q.round,
          attribute: attr
            ? { id: attr.id, name: attr.name, input_type: attr.input_type, scoring_type: attr.scoring_type }
            : null,
        };
      });

    const questionIds = questions.map(q => q.id);

    const { data: allAnswers } = questionIds.length > 0
      ? await supabase
          .from('answers')
          .select(`
            id,
            value,
            points_earned,
            fuzzy_flagged,
            host_approved,
            user_id,
            question_id,
            profile:profiles!user_id (
              id,
              discord_username,
              discord_avatar_url
            )
          `)
          .in('question_id', questionIds)
      : { data: [] };

    const currentIdx = sortedSamples.findIndex(s => s.id === sampleId);
    const nextSample = sortedSamples[currentIdx + 1] ?? null;

    return (
      <div className="min-h-screen">
        <Nav profile={profile} backHref={`/blinds/${blindId}`} backLabel="Lobby" />
        <div className="max-w-2xl mx-auto px-4 py-6">
          <div className="mb-6">
            <SampleProgressSummary
              defaultOpen
              blindId={blindId}
              samples={sortedSamples}
              viewingSampleId={sampleId}
              revealedSampleIds={revealedSampleIds}
              nosedSampleIds={nosedSampleIds}
              nosingEnabled={blind.nosing_enabled}
              allNoseFirst={blind.round_order === 'all_nose_first'}
            />
          </div>
          <RevealCard
            blindId={blindId}
            sample={sample}
            attributes={attributes as any ?? []}
            questions={questions as any ?? []}
            allAnswers={allAnswers as any ?? []}
            currentUserId={user.id}
            nextSample={nextSample}
          />
        </div>
      </div>
    );
  }

  // Pre-reveal: build questions for the current phase. Attribute values are
  // deliberately left out — they're the answers.
  const allValidQuestions = (rawQuestions ?? []).map(q => {
    const attr = sampleAttributes?.find(a => a.id === q.attribute_id);
    return {
      id: q.id,
      round: q.round,
      attribute: attr
        ? {
            id: attr.id,
            name: attr.name,
            input_type: attr.input_type,
            scoring_type: attr.scoring_type,
            brackets: attr.brackets,
          }
        : null,
    };
  }).filter(q => q.attribute);

  // Determine phase
  const hasNoseQuestions = allValidQuestions.some(q => q.round === 'nose');
  const phase: 'nose' | 'taste' =
    blind.nosing_enabled && hasNoseQuestions && !hasNosed ? 'nose' : 'taste';

  const validQuestions = blind.nosing_enabled
    ? allValidQuestions.filter(q => q.round === phase)
    : allValidQuestions;

  const questionIds = validQuestions.map(q => q.id);

  const hasWhoQuestion = allValidQuestions.some(
    q => q.attribute?.name === 'who submitted this'
  );

  const [{ data: existingAnswers }, { data: memberRows }] = await Promise.all([
    questionIds.length > 0
      ? supabase
          .from('answers')
          .select('id, question_id, value, submitted_at')
          .eq('user_id', user.id)
          .in('question_id', questionIds)
      : Promise.resolve({ data: [] }),
    hasWhoQuestion
      ? supabase
          .from('blind_members')
          .select('profile:profiles!user_id(discord_username)')
          .eq('blind_id', blindId)
      : Promise.resolve({ data: [] }),
  ]);
  const participants = (memberRows ?? [])
    .map((m: any) => m.profile?.discord_username as string)
    .filter(Boolean)
    .sort();

  const currentIdx = sortedSamples.findIndex(s => s.id === sampleId);
  const nextSample = sortedSamples[currentIdx + 1] ?? null;

  return (
    <div className="min-h-screen">
      <Nav profile={profile} backHref={`/blinds/${blindId}`} backLabel="Lobby" />
      <div className="max-w-xl mx-auto px-4 py-6">
        <p className="text-xs text-muted mb-3">{blind.name}</p>
        <div className="mb-6">
          <SampleProgressSummary
            blindId={blindId}
            samples={sortedSamples}
            viewingSampleId={sampleId}
            revealedSampleIds={revealedSampleIds}
            nosedSampleIds={nosedSampleIds}
            nosingEnabled={blind.nosing_enabled}
            allNoseFirst={blind.round_order === 'all_nose_first'}
          />
        </div>
        <div className="mb-4">
          {blind.nosing_enabled && (
            <div className="flex justify-center mb-2">
              <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider ${
                phase === 'nose'
                  ? 'bg-amber text-black'
                  : 'border border-[#444] text-parchment'
              }`}>
                {phase === 'nose' ? 'Nosing Round' : 'Tasting Round'}
              </span>
            </div>
          )}
          <h1 className="text-2xl font-display italic font-bold text-parchment">
            Sample {sample.label}
          </h1>
        </div>
        <p className="text-sm text-smoke mb-4">
          Answer all questions below, then submit to {phase === 'nose' ? 'lock in your nose notes' : 'reveal and move on'}.
        </p>
        <QuestionSheet
          userId={user.id}
          blindId={blindId}
          sampleId={sampleId}
          sampleLabel={sample.label}
          questions={validQuestions as any}
          existingAnswers={existingAnswers as any ?? []}
          phase={phase}
          nextSampleLabel={nextSample?.label}
          participants={participants}
        />
      </div>
    </div>
  );
}
