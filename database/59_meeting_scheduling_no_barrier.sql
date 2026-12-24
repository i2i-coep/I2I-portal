-- ============================================================================
-- Remove the "accept-first" barrier from meeting scheduling, and extend who
-- can take part:
--
--   - A time can be SUGGESTED by the Ambassador OR Chief Ambassador (backup,
--     for when the Ambassador isn't around to run it).
--   - Suggesting a time never blocks SCHEDULING the actual meet -- raising a
--     meeting has never required an accepted proposal (see
--     app/api/portal/raise-meeting/route.ts), only the UI enforced that; this
--     migration lines the RLS up with that same no-barrier model.
--   - The Mentor and the team can each Accept a suggested time, or suggest a
--     different one of their own (a straight decline-only dead end isn't
--     useful here).
--   - The Chief Ambassador can see everything on any team they oversee --
--     already true today via is_team_member_or_staff(), since the chief
--     ambassador portfolio clustering (58_chief_ambassador_portfolio_clusters)
--     gives them their own project_assignments row per team.
-- ============================================================================

drop policy if exists meeting_proposals_ambassador_insert on meeting_proposals;
drop policy if exists meeting_proposals_insert on meeting_proposals;
create policy meeting_proposals_insert on meeting_proposals
  for insert with check (is_team_member_or_staff(team_id));

drop policy if exists meeting_proposals_respond on meeting_proposals;
create policy meeting_proposals_respond on meeting_proposals
  for update using (is_team_member_or_staff(team_id));
