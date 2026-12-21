-- ----------------------------------------------------------------------------
-- Participants (team leaders) could read every column of their team's
-- `meetings` rows, including mentor_score, ambassador_score, and every
-- score_criterion_*/ambassador_score_criterion_* field -- RLS only ever
-- controlled which ROWS were visible (meetings_visible_to_team used
-- is_team_member_or_staff(), which treats the team leader as a member), and
-- Postgres has no column-level RLS, so once a row is visible every column in
-- it is too. The participant-facing MeetingsPanel UI already hid the score
-- badges for role === "participant", but that's a display choice only -- the
-- values were still fetched into the browser, and a team leader could pull
-- them directly off the REST API regardless of what the UI happened to ask
-- for. Scores must not reach a participant at all until the Secretary
-- decides to release them, so this is enforced here at the data layer.
--
-- Fix: meetings' own SELECT policy no longer matches the team leader at all
-- (only staff assigned to the team, or the Secretary, same as every other
-- meetings_* policy already required an explicit project_assignments row).
-- Participants instead get a SECURITY DEFINER function that returns only
-- the non-score columns, re-checking team leadership itself since RLS no
-- longer grants it a path to the base table.
-- ----------------------------------------------------------------------------

drop policy if exists meetings_visible_to_team on meetings;

create policy meetings_visible_to_staff_and_secretary on meetings
  for select using (
    is_secretary()
    or exists (
      select 1 from project_assignments pa
      where pa.team_id = meetings.team_id and pa.staff_id = auth.uid()
    )
  );

create or replace function get_team_meetings_participant_safe(p_team_id uuid)
returns table (
  id uuid,
  meeting_type text,
  meeting_date date,
  meeting_time time,
  meet_link text,
  mentor_confirmed boolean,
  status text
)
language sql
security definer
set search_path = public
as $$
  select m.id, m.meeting_type, m.meeting_date, m.meeting_time, m.meet_link,
         m.mentor_confirmed, m.status
  from meetings m
  join teams t on t.id = m.team_id
  where m.team_id = p_team_id
    and t.leader_auth_id = auth.uid()
  order by m.meeting_date desc;
$$;

grant execute on function get_team_meetings_participant_safe(uuid) to authenticated;
