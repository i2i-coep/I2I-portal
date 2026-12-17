-- ============================================================================
-- PER-STAFF PROJECT CAP OVERRIDE
--
-- The real allocation data shows ambassador project limits are NOT a flat 2
-- for everyone — the Secretary's own "Ambassador-wise" sheet carries a
-- per-ambassador "Project Limit" column, and 37 of the 55 ambassadors this
-- cycle are meant to take up to 3 projects (not 2). The hardcoded per-role
-- cap from migration 49 rejected every one of those 3rd assignments.
--
-- Fix: staff_profiles gets an optional project_cap override. When set, it
-- wins over the role default; when null (the common case), the existing
-- per-role default (mentor 2, ambassador 2, chief_ambassador 30) still
-- applies exactly as before. No existing behavior changes until a cap is
-- explicitly set for a specific staff member.
-- ============================================================================

alter table staff_profiles add column if not exists project_cap int;

create or replace function enforce_assignment_rules()
returns trigger as $$
declare
  v_current_count int;
  v_staff_role user_role;
  v_staff_cap int;
  v_cap int;
begin
  select role, project_cap into v_staff_role, v_staff_cap from staff_profiles where id = new.staff_id;

  v_cap := coalesce(
    v_staff_cap,
    case new.assignment_role
      when 'mentor' then 2
      when 'ambassador' then 2
      when 'chief_ambassador' then 30
    end
  );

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

create or replace view staff_assignment_capacity as
select
  sp.id as staff_id,
  sp.full_name,
  sp.role,
  count(pa.id) as current_projects,
  coalesce(
    sp.project_cap,
    case sp.role
      when 'mentor' then 2
      when 'ambassador' then 2
      when 'chief_ambassador' then 30
      else 0
    end
  ) - count(pa.id) as remaining_capacity
from staff_profiles sp
left join project_assignments pa on pa.staff_id = sp.id
where sp.role in ('mentor', 'ambassador', 'chief_ambassador')
group by sp.id, sp.full_name, sp.role, sp.project_cap;
