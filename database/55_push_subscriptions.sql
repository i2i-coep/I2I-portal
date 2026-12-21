-- ============================================================================
-- Browser/mobile push notifications (the "toast in the corner of your
-- screen" kind) for Participant/Mentor/Ambassador/Chief Ambassador -- not
-- Secretary, same scope as the clickable in-app notifications in
-- 54_chat_message_notifications.sql.
--
-- Two parts:
--   1. push_subscriptions: one row per browser/device a person has turned
--      notifications on in, written by them via /api/push/subscribe.
--   2. A trigger on in_app_notifications that calls a Vercel API route
--      (via pg_net, Supabase's built-in HTTP-from-Postgres extension) the
--      instant a notification is inserted, which is what actually sends the
--      push. This reuses in_app_notifications as the single source of
--      "something happened" -- chat messages and meeting-raised already
--      insert into it (see 43_mentorship_meeting_scheduling.sql and
--      54_chat_message_notifications.sql), so both already trigger a push
--      with zero extra wiring.
--
-- >>> BEFORE RUNNING THIS: replace the two placeholders below --
--     <<YOUR_APP_URL>> with your real deployed site (e.g.
--     https://your-domain.vercel.app, no trailing slash) and
--     <<YOUR_PUSH_WEBHOOK_SECRET>> with a long random string you also set as
--     the PUSH_WEBHOOK_SECRET environment variable in Vercel. This is a
--     shared secret so that only your own backend's pg_net call can trigger
--     a send -- anyone else hitting /api/push/send without it gets a 401.
-- ============================================================================

create extension if not exists pg_net with schema extensions;

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_auth_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user on push_subscriptions(user_auth_id);

alter table push_subscriptions enable row level security;

drop policy if exists push_subscriptions_own on push_subscriptions;
create policy push_subscriptions_own on push_subscriptions
  for all using (user_auth_id = auth.uid())
  with check (user_auth_id = auth.uid());

-- No secretary/service-role read policy needed -- /api/push/send uses the
-- admin client (service role), which bypasses RLS entirely to read every
-- recipient's subscriptions regardless of whose they are.

create or replace function notify_push_on_new_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform net.http_post(
    url := '<<YOUR_APP_URL>>/api/push/send',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', '<<YOUR_PUSH_WEBHOOK_SECRET>>'),
    body := jsonb_build_object(
      'id', new.id,
      'recipient_auth_id', new.recipient_auth_id,
      'type', new.type,
      'title', new.title,
      'body', new.body,
      'team_id', new.team_id
    )
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_push_on_new_notification on in_app_notifications;
create trigger trg_notify_push_on_new_notification
  after insert on in_app_notifications
  for each row execute function notify_push_on_new_notification();
