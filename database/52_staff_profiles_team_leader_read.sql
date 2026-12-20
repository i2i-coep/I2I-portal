-- ============================================================================
-- FIX: participants can never see their assigned mentor/ambassador/chief
-- ambassador's NAME, even after 18_fix_project_assignments_leader_read.sql /
-- 37_restore_missing_core_policies.sql granted them read access to the
-- project_assignments ROW itself.
--
-- The Participant Mentorship Dashboard and My Team pages both select
-- project_assignments joined to staff_profiles(full_name[, email, phone]).
-- Seeing the assignment row is not enough -- PostgREST/Supabase also
-- enforces RLS on the embedded staff_profiles relation. staff_profiles only
-- has two SELECT policies: staff_read_own (id = auth.uid()) and
-- staff_read_loop_peers (49_phase3_loop_chief_ambassador.sql, which requires
-- the REQUESTER to themselves have a project_assignments row). A
-- participant is never a row in staff_profiles at all -- they're a team's
-- leader_auth_id -- so neither policy ever applies to them. The embedded
-- staff_profiles object silently comes back null, and toStaffName() in both
-- pages falls back to "Not yet assigned" regardless of whether a real
-- assignment exists. This is universal across every participant team, not
-- specific to any one of them.
--
-- Mirrors the same "do I lead a team this staff member is assigned to"
-- shape as assignments_team_leader_read, just checked from the
-- staff_profiles side.
-- ============================================================================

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
