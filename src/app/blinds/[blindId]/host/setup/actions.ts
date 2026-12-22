'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { rescoreSample } from '@/lib/scoring';
import { missingFieldLabels } from '@/lib/sampleFields';

export interface AttributeInput {
  name: string;
  value: string;
  inputType: 'text' | 'dropdown' | 'numeric' | 'boolean';
  scoringType: 'exact' | 'bracket';
  brackets: Array<{ max_delta: number; points: number }> | null;
  rounds: Array<'nose' | 'taste'>;
}

export async function saveSample(
  blindId: string,
  sampleId: string | null,
  data: {
    label: string;
    displayOrder: number;
    bottleImageUrl?: string | null;
    attributes: AttributeInput[];
  }
): Promise<{ id: string } | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  // Drafts may be saved incomplete; once the blind is live, tasters would see
  // the blank field as an unwinnable question
  const { data: blind } = await supabase.from('blinds').select('status').eq('id', blindId).single();
  const blankFields = missingFieldLabels(data.attributes);
  if (blind?.status === 'active' && blankFields.length > 0) {
    return { error: `Fill in or remove: ${blankFields.join(', ')}` };
  }

  if (sampleId) {
    // Update sample metadata
    await supabase
      .from('samples')
      .update({
        label: data.label,
        display_order: data.displayOrder,
        bottle_image_url: data.bottleImageUrl ?? null,
      })
      .eq('id', sampleId);

    // Fetch existing attributes and their questions
    const { data: existingAttrs } = await supabase
      .from('attributes')
      .select('id, name, questions(id, round)')
      .eq('sample_id', sampleId);

    const existingByName: Record<string, { id: string; questions: Array<{ id: string; round: string }> }> =
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Object.fromEntries((existingAttrs ?? []).map((a: any) => [a.name, { id: a.id, questions: a.questions ?? [] }]));

    const newNames = new Set(data.attributes.map(a => a.name));

    // Remove attributes that are no longer in the new set (cascades to questions + answers)
    for (const [name, existing] of Object.entries(existingByName)) {
      if (!newNames.has(name)) {
        await supabase.from('attributes').delete().eq('id', existing.id);
      }
    }

    // Upsert each attribute
    for (const attr of data.attributes) {
      let attrId: string;

      if (existingByName[attr.name]) {
        // Update existing attribute in place — preserves question/answer rows
        attrId = existingByName[attr.name].id;
        await supabase
          .from('attributes')
          .update({
            value: attr.value,
            input_type: attr.inputType,
            scoring_type: attr.scoringType,
            brackets: attr.brackets,
          })
          .eq('id', attrId);

        // Sync rounds: add new, remove dropped
        const existingQuestions = existingByName[attr.name].questions;
        const existingRounds = new Set(existingQuestions.map(q => q.round));
        const newRounds = new Set<string>(attr.rounds);

        for (const q of existingQuestions) {
          if (!newRounds.has(q.round)) {
            await supabase.from('questions').delete().eq('id', q.id);
          }
        }
        for (const round of attr.rounds) {
          if (!existingRounds.has(round)) {
            await supabase.from('questions').insert({ attribute_id: attrId, round });
          }
        }
      } else {
        // New attribute — insert with questions
        const { data: newAttr } = await supabase
          .from('attributes')
          .insert({
            sample_id: sampleId,
            name: attr.name,
            value: attr.value,
            input_type: attr.inputType,
            scoring_type: attr.scoringType,
            brackets: attr.brackets,
          })
          .select('id')
          .single();

        if (!newAttr) throw new Error('Failed to create attribute');
        attrId = newAttr.id;

        if (attr.rounds.length > 0) {
          await supabase
            .from('questions')
            .insert(attr.rounds.map(round => ({ attribute_id: attrId, round })));
        }
      }
    }

    // Rescore all submitted answers with the updated attribute values
    await rescoreSample(sampleId);
    revalidatePath('/stats');
  } else {
    // Insert new sample
    const { data: sample } = await supabase
      .from('samples')
      .insert({
        blind_id: blindId,
        label: data.label,
        display_order: data.displayOrder,
        bottle_image_url: data.bottleImageUrl ?? null,
      })
      .select('id')
      .single();

    if (!sample) throw new Error('Failed to create sample');
    sampleId = sample.id;

    // Insert attributes + questions
    for (const attr of data.attributes) {
      const { data: attribute } = await supabase
        .from('attributes')
        .insert({
          sample_id: sampleId,
          name: attr.name,
          value: attr.value,
          input_type: attr.inputType,
          scoring_type: attr.scoringType,
          brackets: attr.brackets,
        })
        .select('id')
        .single();

      if (!attribute) throw new Error('Failed to create attribute');

      if (attr.rounds.length > 0) {
        await supabase
          .from('questions')
          .insert(attr.rounds.map(round => ({ attribute_id: attribute.id, round })));
      }
    }
  }

  revalidatePath(`/blinds/${blindId}/host/setup`);

  const { data: adventRow } = await supabase
    .from('advent_calendars')
    .select('id')
    .eq('blind_id', blindId)
    .maybeSingle();
  if (adventRow) revalidatePath(`/advent/${adventRow.id}`);

  return { id: sampleId };
}

export async function deleteSample(blindId: string, sampleId: string) {
  const supabase = await createClient();
  await supabase.from('samples').delete().eq('id', sampleId);
  revalidatePath(`/blinds/${blindId}/host/setup`);
}

export async function activateBlind(blindId: string): Promise<{ redirectTo: string } | { error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  const { data: samples } = await supabase
    .from('samples')
    .select('label, attributes(name, value, input_type, scoring_type)')
    .eq('blind_id', blindId)
    .order('display_order');

  const blankFields = (samples ?? []).flatMap(s =>
    missingFieldLabels(s.attributes.map(a => ({ name: a.name, value: a.value, inputType: a.input_type, scoringType: a.scoring_type ?? 'exact' })))
      .map(label => `${label} (Sample ${s.label})`)
  );
  if (blankFields.length > 0) {
    return { error: `Fill in or remove: ${blankFields.join(', ')}` };
  }

  await supabase
    .from('blinds')
    .update({ status: 'active' })
    .eq('id', blindId);

  // No-op for regular blinds; marks the advent calendar complete if one exists
  await supabase
    .from('advent_calendars')
    .update({ status: 'complete' })
    .eq('blind_id', blindId);

  return { redirectTo: `/blinds/${blindId}/host` };
}
