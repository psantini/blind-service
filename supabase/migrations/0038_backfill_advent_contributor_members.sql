-- Contributors were meant to be added to blind_members on submission, but that
-- upsert ran through the session client and its result was never checked, so
-- some contributors are missing from their advent's blind. Add every
-- contributor who has an assignment as a participant. Existing members
-- (including the host) are left untouched, so this is safe to re-run.
insert into public.blind_members (blind_id, user_id, role)
select distinct ac.blind_id, aa.contributor_user_id, 'participant'
from public.advent_assignments aa
join public.advent_calendars ac on ac.id = aa.advent_calendar_id
on conflict (blind_id, user_id) do nothing;
