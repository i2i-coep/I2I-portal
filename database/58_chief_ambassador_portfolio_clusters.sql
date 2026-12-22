-- Restructures Chief Ambassador oversight from "independently picked per
-- project" to "derived from which Ambassador owns the project." Mentor and
-- Ambassador assignments are untouched by this file -- only the
-- chief_ambassador rows in project_assignments get rewritten.
--
-- Ambassadors are grouped into clusters of 3-4, one cluster per active
-- Chief Ambassador, and every project under an Ambassador in a cluster
-- gets that cluster's Chief Ambassador. VFX/Media and Web portfolio CAs
-- (Mahesh Chavan, Aryan Divekar, Shambhuraje Gosavi, Yash Shingavi) are
-- capped at 3 ambassadors each; the rest can take 4. With 55 real active
-- ambassadors (one more, "Demo Ambassador", is leftover test data and is
-- excluded from the real clustering) and 16 active chief ambassadors,
-- that works out to 7 chief ambassadors with 4 ambassadors each and 9
-- with 3 each (7*4 + 9*3 = 55).
--
-- The specific ambassador-to-cluster pairing below is an arbitrary,
-- deterministic split (alphabetical by name) -- there's no sector-fit
-- signal to go on for this administrative grouping, unlike mentor
-- pairing. Swap individual people between clusters afterwards via the
-- Reassignment panel if a specific pairing matters.

-- Persist the grouping so future ambassador assignments (Loop Mapping
-- import, Reassignment panel, Ambassador Auto-Match) automatically
-- inherit the right chief ambassador instead of getting one picked
-- independently again.
create table if not exists ambassador_chief_ambassador_mapping (
  ambassador_id uuid primary key references staff_profiles(id) on delete cascade,
  chief_ambassador_id uuid not null references staff_profiles(id) on delete restrict,
  assigned_at timestamptz not null default now()
);

alter table ambassador_chief_ambassador_mapping enable row level security;

drop policy if exists ambassador_ca_mapping_secretary_all on ambassador_chief_ambassador_mapping;
create policy ambassador_ca_mapping_secretary_all on ambassador_chief_ambassador_mapping
  for all
  using (exists (select 1 from staff_profiles where id = auth.uid() and role = 'secretary'))
  with check (exists (select 1 from staff_profiles where id = auth.uid() and role = 'secretary'));

drop policy if exists ambassador_ca_mapping_own_read on ambassador_chief_ambassador_mapping;
create policy ambassador_ca_mapping_own_read on ambassador_chief_ambassador_mapping
  for select
  using (ambassador_id = auth.uid() or chief_ambassador_id = auth.uid());

-- One-time clustering: number the 55 real active ambassadors
-- deterministically, then bucket them into fixed-size ranges mapped to
-- each chief ambassador by name.
with ranked_ambassadors as (
  select id, row_number() over (order by full_name) as rn
  from staff_profiles
  where role = 'ambassador' and is_active = true and full_name <> 'Demo Ambassador'
),
cluster_bounds (chief_ambassador_name, lo, hi) as (
  values
    ('Akanksha Hange', 1, 4),
    ('Avishkar Kadam', 5, 8),
    ('Jayraj Chavan', 9, 12),
    ('Jeevika Takpere', 13, 16),
    ('Prajakta Adlinge', 17, 20),
    ('Priyanshu Salve', 21, 24),
    ('Rammya Shete', 25, 28),
    ('Riddhi Lohiya', 29, 31),
    ('Riddhi Narkhede', 32, 34),
    ('Rohan Mundada', 35, 37),
    ('Sanchit Patil', 38, 40),
    ('Tejashwi Ingale', 41, 43),
    ('Mahesh Chavan', 44, 46),
    ('Aryan Divekar', 47, 49),
    ('Shambhuraje Gosavi', 50, 52),
    ('Yash Shingavi', 53, 55)
),
mapped as (
  select
    ra.id as ambassador_id,
    sp_ca.id as chief_ambassador_id
  from ranked_ambassadors ra
  join cluster_bounds cb on ra.rn between cb.lo and cb.hi
  join staff_profiles sp_ca
    on sp_ca.full_name = cb.chief_ambassador_name
   and sp_ca.role = 'chief_ambassador'
   and sp_ca.is_active = true
)
insert into ambassador_chief_ambassador_mapping (ambassador_id, chief_ambassador_id)
select ambassador_id, chief_ambassador_id from mapped
on conflict (ambassador_id) do update set chief_ambassador_id = excluded.chief_ambassador_id;

-- Rewrite chief_ambassador on every project that already has an
-- ambassador assigned, to match that ambassador's cluster. Done one
-- row at a time with its own exception handler (not one bulk insert)
-- so that a single rejection -- eg a chief ambassador with an
-- unusually low project_cap override -- can't roll back every other
-- valid reassignment in the same statement, the same failure mode the
-- ambassador auto-match route just hit live.
do $$
declare
  rec record;
  v_errors text := '';
  v_error_count int := 0;
begin
  for rec in
    select pa.team_id, m.chief_ambassador_id
    from project_assignments pa
    join ambassador_chief_ambassador_mapping m on m.ambassador_id = pa.staff_id
    where pa.assignment_role = 'ambassador'
  loop
    begin
      insert into project_assignments (team_id, staff_id, assignment_role)
      values (rec.team_id, rec.chief_ambassador_id, 'chief_ambassador')
      on conflict (team_id, assignment_role) do update set staff_id = excluded.staff_id;
    exception when others then
      v_error_count := v_error_count + 1;
      v_errors := v_errors || rec.team_id || ': ' || sqlerrm || e'\n';
    end;
  end loop;

  if v_error_count > 0 then
    raise notice '% chief ambassador reassignment(s) failed: %', v_error_count, v_errors;
  else
    raise notice 'All chief ambassador reassignments applied successfully.';
  end if;
end $$;

-- Keep this in sync going forward: whenever a project gets a (new)
-- ambassador, give it that ambassador's mapped chief ambassador too,
-- instead of leaving chief_ambassador to be picked independently.
create or replace function sync_chief_ambassador_from_mapping() returns trigger as $$
declare
  v_ca_id uuid;
begin
  select chief_ambassador_id into v_ca_id
  from ambassador_chief_ambassador_mapping
  where ambassador_id = new.staff_id;

  if v_ca_id is not null then
    insert into project_assignments (team_id, staff_id, assignment_role)
    values (new.team_id, v_ca_id, 'chief_ambassador')
    on conflict (team_id, assignment_role) do update set staff_id = excluded.staff_id;
  end if;

  return new;
end;
$$ language plpgsql;

drop trigger if exists sync_chief_ambassador_after_ambassador_insert on project_assignments;
create trigger sync_chief_ambassador_after_ambassador_insert
  after insert on project_assignments
  for each row
  when (new.assignment_role = 'ambassador')
  execute function sync_chief_ambassador_from_mapping();
