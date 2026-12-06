-- ============================================================================
-- PHASE 3 LOOP — CHIEF AMBASSADOR AS A THIRD, FIRST-CLASS ASSIGNMENT ROLE
--
-- Until now project_assignments only ever held 'mentor' and 'ambassador' rows
-- per team; a Chief Ambassador only ever showed up by being slotted into the
-- *ambassador* role (allowed by the old role-sanity check below), which is
-- exactly the conflation the Secretary asked to undo: Chief Ambassadors now
-- get their own real slot per team, forming a 4-way loop with the mentor,
-- the ambassador and the team itself. Chief Ambassador does not gate
-- anything (team status still only auto-advances once mentor+ambassador are
-- both set, unchanged below) and does not need any new RLS — this role lands
-- on is_team_member_or_staff() automatically the same way mentor/ambassador
-- already do, since that function only ever checks for *a* project_assignments
-- row for (team_id, staff_id), never a specific assignment_role.
--
-- Also moves from one hardcoded 3-project cap for every role to per-role
-- caps: mentor 2, ambassador 2 (per the Secretary's explicit "max 2 teams"),
-- chief_ambassador a generous 30 (10-11 CAs splitting ~140 funded teams is
-- ~13-14 each — nowhere near the old cap of 3, and there's no fixed number
-- of CAs this cycle, so this is a soft safety net against a fat-fingered
-- assignment, not a real business limit).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Allow 'chief_ambassador' as a legal assignment_role value.
-- ----------------------------------------------------------------------------
alter table project_assignments drop constraint if exists project_assignments_assignment_role_check;
alter table project_assignments add constraint project_assignments_assignment_role_check
  check (assignment_role in ('mentor', 'ambassador', 'chief_ambassador'));

-- unique(team_id, assignment_role) already in place from 01_schema.sql needs
-- no change — it already supports "at most one row per role per team" for
-- any number of distinct role values, so a team can now hold at most one
-- mentor + one ambassador + one chief_ambassador row.

-- ----------------------------------------------------------------------------
-- 2. notification_queue needs a type for "you've been added to a team as
--    Chief Ambassador" — added as a new enum value (never removes existing
--    ones, safe to run even if already present).
-- ----------------------------------------------------------------------------
alter type notification_type add value if not exists 'chief_ambassador_assigned';

-- ----------------------------------------------------------------------------
-- 3. Role-based caps + tightened role-sanity check (ambassador slot no
--    longer accepts chief_ambassador staff — they get their own slot now)
--    + chief_ambassador notifies only the CA themself, never the team
--    leader (the Chief Ambassador is intentionally invisible to
--    participants — they only ever see their mentor and ambassador).
-- ----------------------------------------------------------------------------
create or replace function enforce_assignment_rules()
returns trigger as $$
declare
  v_current_count int;
  v_staff_role user_role;
  v_cap int;
begin
  select role into v_staff_role from staff_profiles where id = new.staff_id;

  v_cap := case new.assignment_role
    when 'mentor' then 2
    when 'ambassador' then 2
    when 'chief_ambassador' then 30
  end;

  select count(*) into v_current_count
  from project_assignments
  where staff_id = new.staff_id;

  if v_current_count >= v_cap then
    raise exception
      'Assignment rejected: this staff member already has % project(s) (max % for %).',
      v_current_count, v_cap, new.assignment_role;
  end if;

  if new.assignment_role = 'mentor' and v_staff_role != 'mentor' then
    raise exception
      'Assignment rejected: staff member''s role is %, not mentor.', v_staff_role;
  end if;

  if new.assignment_role = 'ambassador' and v_staff_role != 'ambassador' then
    raise exception
      'Assignment rejected: staff member''s role is %, not ambassador.', v_staff_role;
  end if;

  if new.assignment_role = 'chief_ambassador' and v_staff_role != 'chief_ambassador' then
    raise exception
      'Assignment rejected: staff member''s role is %, not chief_ambassador.', v_staff_role;
  end if;

  return new;
end;
$$ language plpgsql;

create or replace function after_assignment_created()
returns trigger as $$
declare
  v_team record;
  v_staff record;
  v_mentor_count int;
  v_ambassador_count int;
begin
  select project_code, team_name, leader_email, leader_phone into v_team
  from teams where id = new.team_id;

  select full_name, email, phone into v_staff
  from staff_profiles where id = new.staff_id;

  -- Notify the mentor/ambassador/chief-ambassador themself.
  insert into notification_queue (type, channel, recipient_email, team_id, staff_id, payload)
  values (
    (case new.assignment_role
      when 'mentor' then 'mentor_assigned'
      when 'ambassador' then 'ambassador_assigned'
      else 'chief_ambassador_assigned'
    end)::notification_type,
    'email',
    v_staff.email,
    new.team_id,
    new.staff_id,
    jsonb_build_object(
      'staff_name', v_staff.full_name,
      'project_code', v_team.project_code,
      'team_name', v_team.team_name
    )
  );

  -- Notify the team leader who their mentor/ambassador is — Chief Ambassador
  -- is deliberately left out here, since they play no role visible to the
  -- team itself.
  if new.assignment_role in ('mentor', 'ambassador') then
    insert into notification_queue (type, channel, recipient_phone, team_id, staff_id, payload)
    values (
      'team_notified_of_mentor',
      'whatsapp',
      v_team.leader_phone,
      new.team_id,
      new.staff_id,
      jsonb_build_object(
        'role', new.assignment_role,
        'staff_name', v_staff.full_name,
        'project_code', v_team.project_code
      )
    );
  end if;

  -- Auto-advance team status once BOTH mentor and ambassador are filled —
  -- unchanged, chief_ambassador was never part of this gate and still isn't.
  select count(*) into v_mentor_count
  from project_assignments where team_id = new.team_id and assignment_role = 'mentor';
  select count(*) into v_ambassador_count
  from project_assignments where team_id = new.team_id and assignment_role = 'ambassador';

  if v_mentor_count > 0 and v_ambassador_count > 0 then
    update teams set status = 'shortlisted_phase3' where id = new.team_id;
  end if;

  return new;
end;
$$ language plpgsql;

-- ----------------------------------------------------------------------------
-- 4. Let loop peers read each other's contact details.
--
-- staff_profiles RLS (03_rls_policies.sql) only ever allowed a staff member
-- to read their OWN row (or the Secretary, who sees everyone) — there was
-- never a policy letting a Mentor see their team's Ambassador's name/email/
-- phone or vice versa. That select silently returns zero rows under RLS
-- (no error), so the Mentor/Ambassador "My Teams" contact-info displays
-- have likely never actually shown anything for each other. The new Chief
-- Ambassador overview needs this same visibility for both the mentor and
-- the ambassador on each of their teams, so this fixes it generally: any
-- staff member can read another staff member's profile if the two share at
-- least one team in project_assignments (any role combination) — covers
-- mentor<->ambassador, mentor<->chief_ambassador, and ambassador<->chief_ambassador
-- all at once, in every direction.
-- ----------------------------------------------------------------------------
drop policy if exists staff_read_loop_peers on staff_profiles;
create policy staff_read_loop_peers on staff_profiles
  for select using (
    exists (
      select 1
      from project_assignments mine
      join project_assignments theirs on theirs.team_id = mine.team_id
      where mine.staff_id = auth.uid()
        and theirs.staff_id = staff_profiles.id
    )
  );

-- ----------------------------------------------------------------------------
-- 5. Capacity view: per-role cap instead of one hardcoded 3 for everyone.
-- ----------------------------------------------------------------------------
create or replace view staff_assignment_capacity as
select
  sp.id as staff_id,
  sp.full_name,
  sp.role,
  count(pa.id) as current_projects,
  (case sp.role
    when 'mentor' then 2
    when 'ambassador' then 2
    when 'chief_ambassador' then 30
    else 0
  end) - count(pa.id) as remaining_capacity
from staff_profiles sp
left join project_assignments pa on pa.staff_id = sp.id
where sp.role in ('mentor', 'ambassador', 'chief_ambassador')
group by sp.id, sp.full_name, sp.role;
