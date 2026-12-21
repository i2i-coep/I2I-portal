-- ----------------------------------------------------------------------------
-- New chat messages never produced an in_app_notifications row at all, so
-- the bell (and any "Unread Messages" stat built from it) had nothing to
-- show, and there was no way to click straight through to the team whose
-- chat actually has something new. This adds the same after-insert trigger
-- pattern already used for assignments (after_assignment_created,
-- 06_phase3_automation.sql) and meetings (raise-meeting route), but for
-- discussion_messages: every OTHER person on the team (the leader, plus
-- their mentor/ambassador/chief ambassador) gets a 'chat_message'
-- notification pointing at that team, excluding the sender themself.
--
-- SECURITY DEFINER is required here, unlike after_assignment_created(): that
-- one only ever actually fires from either the service-role admin client or
-- the Secretary's own session (which satisfies notification_queue's
-- is_secretary()-based policy regardless of whose row it is), so it never
-- needed to bypass RLS itself. A chat message can be sent by literally any
-- team member -- participant, mentor, ambassador, or chief ambassador --
-- none of whom can satisfy in_app_notifications' "no insert policy at all,
-- service-role only" rule on their own. Without SECURITY DEFINER this
-- trigger would fail RLS on every single send.
-- ----------------------------------------------------------------------------

create or replace function after_discussion_message_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team teams%rowtype;
  v_title text;
  v_body text;
  v_recipient_id uuid;
begin
  select * into v_team from teams where id = new.team_id;
  if v_team.id is null then
    return new;
  end if;

  v_title := 'New message — ' || coalesce(v_team.project_code, v_team.team_name);
  v_body := new.sender_name || ': ' || left(new.message, 140);

  if v_team.leader_auth_id is not null and v_team.leader_auth_id <> new.sender_auth_id then
    insert into in_app_notifications (recipient_auth_id, type, title, body, team_id)
    values (v_team.leader_auth_id, 'chat_message', v_title, v_body, new.team_id);
  end if;

  for v_recipient_id in
    select staff_id from project_assignments
    where team_id = new.team_id and staff_id <> new.sender_auth_id
  loop
    insert into in_app_notifications (recipient_auth_id, type, title, body, team_id)
    values (v_recipient_id, 'chat_message', v_title, v_body, new.team_id);
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_after_discussion_message_created on discussion_messages;
create trigger trg_after_discussion_message_created
  after insert on discussion_messages
  for each row execute function after_discussion_message_created();
