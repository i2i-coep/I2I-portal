-- ============================================================================
-- REMOVE AMBASSADOR / CHIEF-AMBASSADOR ACCESS TO PHASE 2 FUNDING-REVIEW DATA
--
-- The "Delegated Review" box (components/ambassador/phase2-reviewer-panel.tsx,
-- "Phase 3.0 Projects Assigned To You") is being removed from the Ambassador
-- portal — Ambassadors/Chief Ambassadors should not see bills/quotations,
-- bank/passbook details, fast-screening, or funding decisions.
--
-- Hiding the UI isn't enough: RLS gates rows, not features, so the grants
-- that let a delegated reviewer read/update phase2_applications and the
-- matching teams row (19_phase2_reviewer_delegation.sql) must be revoked
-- too, or this data is still reachable by calling the Supabase client
-- directly, bypassing the removed UI entirely.
--
-- phase2_reviewer_assignments itself (who was delegated what) is left in
-- place as a historical record, same as phase1_reviewer_assignments.
-- ============================================================================

drop policy if exists phase2_reviewer_read on phase2_applications;
drop policy if exists phase2_reviewer_update on phase2_applications;
drop policy if exists teams_phase2_reviewer_read on teams;
drop policy if exists teams_phase2_reviewer_update on teams;

-- Storage: this delegated-reviewer read grant for phase2-uploads (bills,
-- passbook, pitch deck) is no longer needed now the feature above is gone.
drop policy if exists phase2_uploads_reviewer_read on storage.objects;

-- Separately, phase2_uploads_assigned_staff_read (13_phase2_uploads.sql)
-- lets ANY Phase 3 mentor/ambassador/chief-ambassador assigned to a team
-- read that team's WHOLE phase2-uploads folder — bills and passbook
-- included, not just the pitch deck they're actually meant to see (the
-- only file components/ambassador/your-projects-list.tsx and
-- components/ambassador/my-teams-list.tsx ever open). Restricted to
-- pitch-deck files only; path convention is {team_id}/{kind}-{filename}
-- (components/participant/file-upload-field.tsx), so the object's second
-- path segment carries the kind prefix.
drop policy if exists phase2_uploads_assigned_staff_read on storage.objects;
create policy phase2_uploads_assigned_staff_read on storage.objects
  for select
  using (
    bucket_id = 'phase2-uploads'
    and split_part(name, '/', 2) like 'pitch-deck-%'
    and exists (
      select 1 from project_assignments pa
      join teams t on t.id = pa.team_id
      where t.id::text = (storage.foldername(name))[1]
      and pa.staff_id = auth.uid()
    )
  );
