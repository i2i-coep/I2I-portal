import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getChiefAmbassadorTeams } from "@/lib/chief-ambassador/teams";

function StatTile({ label, value, accent }: { label: string; value: string | number; accent?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-2 font-display text-3xl font-bold ${accent ? "text-marigold" : "text-ink"}`}>{value}</p>
    </div>
  );
}

export default async function ChiefAmbassadorDashboard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const teams = await getChiefAmbassadorTeams(supabase);
  const teamIds = teams.map((t) => t.id);

  const missingMentor = teams.filter((t) => !t.mentor);
  const missingAmbassador = teams.filter((t) => !t.ambassador);

  const { data: unreadMsgs } = teamIds.length
    ? await supabase
        .from("discussion_messages")
        .select("id, team_id")
        .in("team_id", teamIds)
        .neq("sender_auth_id", user.id)
        .is("deleted_at", null)
    : { data: [] };
  const msgIds = (unreadMsgs ?? []).map((m) => m.id);
  const { data: myReads } = msgIds.length
    ? await supabase.from("message_reads").select("message_id").eq("reader_auth_id", user.id).in("message_id", msgIds)
    : { data: [] };
  const readIds = new Set((myReads ?? []).map((r) => r.message_id));
  const unreadMessageIds = new Set(msgIds.filter((id) => !readIds.has(id)));
  const unreadCount = unreadMessageIds.size;
  const teamsWithUnread = teams.filter((t) =>
    (unreadMsgs ?? []).some((m) => m.team_id === t.id && unreadMessageIds.has(m.id))
  );

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-display text-2xl font-bold text-ink">Chief Ambassador Dashboard</h1>
      <p className="mt-1 text-sm text-muted">
        An overview of every team under you — their mentor, their ambassador, and what&apos;s happening in each.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatTile label="Teams Overseen" value={teams.length} />
        <StatTile label="Missing Mentor" value={missingMentor.length} accent={missingMentor.length > 0} />
        <StatTile label="Missing Ambassador" value={missingAmbassador.length} accent={missingAmbassador.length > 0} />
        <StatTile label="Unread Messages" value={unreadCount} accent={unreadCount > 0} />
      </div>

      <div className="mt-6 rounded-2xl border border-line bg-surface p-5">
        <h3 className="font-display text-sm font-semibold text-ink">Needs Attention</h3>
        {missingMentor.length === 0 && missingAmbassador.length === 0 && teamsWithUnread.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Every team has both a mentor and an ambassador, and no unread messages.</p>
        ) : (
          <ul className="mt-3 space-y-1.5 text-sm">
            {missingMentor.map((t) => (
              <li key={`m-${t.id}`}>
                <Link href={`/portal/ambassador/oversight/teams/${t.id}`} className="text-ink hover:text-marigold">
                  {t.project_code ?? "Pending"} — {t.team_name} has no mentor yet
                </Link>
              </li>
            ))}
            {missingAmbassador.map((t) => (
              <li key={`a-${t.id}`}>
                <Link href={`/portal/ambassador/oversight/teams/${t.id}`} className="text-ink hover:text-marigold">
                  {t.project_code ?? "Pending"} — {t.team_name} has no ambassador yet
                </Link>
              </li>
            ))}
            {teamsWithUnread.map((t) => (
              <li key={`u-${t.id}`}>
                <Link href={`/portal/ambassador/oversight/teams/${t.id}/chat`} className="text-ink hover:text-marigold">
                  {t.project_code ?? "Pending"} — {t.team_name} has unread messages
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 rounded-2xl border border-line bg-surface p-5">
        <h3 className="font-display text-sm font-semibold text-ink">Your Teams</h3>
        {teams.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No teams assigned to you yet.</p>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {teams.map((t) => (
              <Link
                key={t.id}
                href={`/portal/ambassador/oversight/teams/${t.id}`}
                className="rounded-xl border border-line bg-paper p-3 transition hover:border-marigold/40"
              >
                <p className="text-xs font-medium text-muted">{t.project_code ?? "PENDING"}</p>
                <p className="text-sm font-semibold text-ink">{t.team_name}</p>
                <p className="text-xs text-muted">{t.college_name}</p>
                <p className="mt-1.5 text-[11px] text-ink-light">
                  Mentor: {t.mentor?.full_name ?? "Not assigned"} · Ambassador: {t.ambassador?.full_name ?? "Not assigned"}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
