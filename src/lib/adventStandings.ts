import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRows } from '@/lib/supabase/fetchAllRows';

export interface AdventStanding {
  userId: string;
  discordUsername: string;
  daysCompleted: number;
  total: number;
  pending: number;
}

/**
 * Cumulative standings for every member of an advent blind.
 *
 * Uses the admin client because answers RLS hides other members' answers on
 * samples the viewer hasn't revealed yet. Only aggregate numbers are returned,
 * so no answers or correct values reach the client.
 *
 * Answers and reveals are paged: a whole calendar easily exceeds Supabase's
 * 1000-row cap, which would silently drop rows and undercount.
 */
export async function getAdventStandings(
  members: Array<{ user_id: string; profile: { discord_username: string } | null }>,
  sampleIds: string[],
): Promise<AdventStanding[]> {
  const standings = new Map<string, AdventStanding>(
    members.map(m => [m.user_id, {
      userId: m.user_id,
      discordUsername: m.profile?.discord_username ?? 'unknown',
      daysCompleted: 0,
      total: 0,
      pending: 0,
    }])
  );

  if (sampleIds.length > 0) {
    const adminClient = createAdminClient();

    const [{ data: reveals }, { data: attributeRows }] = await Promise.all([
      fetchAllRows(() => adminClient.from('sample_reveals').select('user_id').in('sample_id', sampleIds).order('id')),
      adminClient.from('attributes').select('id').in('sample_id', sampleIds),
    ]);

    for (const reveal of reveals ?? []) {
      const standing = standings.get(reveal.user_id);
      if (standing) standing.daysCompleted++;
    }

    const attrIds = (attributeRows ?? []).map(a => a.id);
    const { data: questionRows } = attrIds.length > 0
      ? await adminClient.from('questions').select('id').in('attribute_id', attrIds)
      : { data: [] };

    const questionIds = (questionRows ?? []).map(q => q.id);
    const { data: answers } = questionIds.length > 0
      ? await fetchAllRows(() => adminClient
          .from('answers')
          .select('user_id, points_earned, fuzzy_flagged, host_approved')
          .in('question_id', questionIds)
          .not('submitted_at', 'is', null)
          .order('id'))
      : { data: [] };

    for (const answer of answers ?? []) {
      const standing = standings.get(answer.user_id);
      if (!standing) continue;
      if (answer.fuzzy_flagged && answer.host_approved === null) {
        standing.pending++;
      } else {
        standing.total += answer.points_earned ?? 0;
      }
    }
  }

  return [...standings.values()].sort((a, b) =>
    b.total - a.total
    || b.daysCompleted - a.daysCompleted
    || a.discordUsername.localeCompare(b.discordUsername)
  );
}
