-- ----------------------------------------------------------------------------
-- Chat messages weren't appearing live in Mentor/Ambassador/Participant Chat
-- (needed a manual page refresh every time) — TeamChat's postgres_changes
-- subscription on discussion_messages/message_reactions/message_reads never
-- fires unless each table is explicitly added to the supabase_realtime
-- publication. Migration 46 already tries this (`alter publication
-- supabase_realtime add table ...`), but if that ALTER PUBLICATION statement
-- fails for any reason — e.g. the publication itself doesn't exist yet on
-- this project — Postgres rolls back the whole script as one implicit
-- transaction, silently undoing it even though the table/column changes
-- earlier in that same file land and the chat UI otherwise looks fine.
--
-- Safe to re-run: creates the publication if missing, and tolerates each
-- table already being a member.
-- ----------------------------------------------------------------------------

do $$
begin
  create publication supabase_realtime;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table discussion_messages;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table message_reactions;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table message_reads;
exception when duplicate_object then null;
end $$;
