-- ============================================================================
-- RE-ASSERT: participant can read their own team's project_assignments rows
-- and the assigned staff member's name.
--
-- The Mentorship Dashboard (app/portal/participant/phase-3/page.tsx) is
-- showing "Not yet assigned" for Mentor/Ambassador/Chief Ambassador even
-- though the Secretary has assigned all three. The code itself is correct
-- (it was already fixed twice before, in 18_fix_project_assignments_
-- leader_read.sql and 52_staff_profiles_team_leader_read.sql) — this is the
-- same failure mode 37_restore_missing_core_policies.sql already documented
-- once: a policy drafted in this repo never actually got run against the
-- live Supabase database, or only partially did, so the join silently
-- returns nothing under RLS (no error).
--
-- This file just re-asserts those same two policies with a DROP IF EXISTS
-- guard, so it's safe to run even if one or both are already live — no
-- "already exists" errors either way. Run this in the Supabase SQL Editor.
-- ============================================================================

drop policy if exists assignments_team_leader_read on project_assignments;
create policy assignments_team_leader_read on project_assignments
  for select using (
    exists (
      select 1 from teams
      where id = project_assignments.team_id and leader_auth_id = auth.uid()
    )
  );

drop policy if exists staff_read_by_team_leader on staff_profiles;
create policy staff_read_by_team_leader on staff_profiles
  for select using (
    exists (
      select 1
      from project_assignments pa
      join teams t on t.id = pa.team_id
      where pa.staff_id = staff_profiles.id
        and t.leader_auth_id = auth.uid()
    )
  );
