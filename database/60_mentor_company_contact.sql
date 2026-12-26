-- ============================================================================
-- Mentors log into the portal with whatever personal email they registered
-- with, which is often different from their official Eaton company email.
-- Ambassadors/Chief Ambassadors need to see the company email too (not
-- replace the login email -- that's the Supabase Auth identity and changing
-- it here would NOT change how they log in), so it gets its own column.
-- ============================================================================

alter table staff_profiles add column if not exists company_email text;
