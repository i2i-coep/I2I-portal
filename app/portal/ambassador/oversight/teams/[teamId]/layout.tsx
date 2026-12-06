import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getChiefAmbassadorTeams } from "@/lib/chief-ambassador/teams";
import { TeamSubNav } from "@/components/chief-ambassador/team-sub-nav";

export default async function ChiefAmbassadorTeamLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ teamId: string }>;
}) {
  const { teamId } = await params;
  const supabase = await createClient();
  const teams = await getChiefAmbassadorTeams(supabase);
  const team = teams.find((t) => t.id === teamId);

  // Not one of this Chief Ambassador's own assigned teams — never render
  // anything about it, not even a "not found" that would confirm the id
  // exists.
  if (!team) redirect("/portal/ambassador/oversight");

  const base = `/portal/ambassador/oversight/teams/${teamId}`;

  return (
    <div className="mx-auto max-w-5xl">
      <p className="text-xs font-medium text-muted">{team.project_code ?? "PENDING"}</p>
      <h1 className="font-display text-2xl font-bold text-ink">{team.team_name}</h1>

      <TeamSubNav base={base} />

      <div className="mt-4">{children}</div>
    </div>
  );
}
