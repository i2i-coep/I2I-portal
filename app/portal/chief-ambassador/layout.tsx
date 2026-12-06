import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageShell } from "@/components/page-shell";
import { ChiefAmbassadorSidebar } from "@/components/chief-ambassador-sidebar";
import { getChiefAmbassadorTeams } from "@/lib/chief-ambassador/teams";

export default async function ChiefAmbassadorLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: staff } = await supabase
    .from("staff_profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .maybeSingle();

  if (!staff || staff.role !== "chief_ambassador") redirect("/dashboard");

  const teams = await getChiefAmbassadorTeams(supabase);

  return (
    <PageShell particles={false} theme="v0" scene3d className="flex min-h-screen flex-col sm:flex-row">
      <ChiefAmbassadorSidebar
        name={staff.full_name}
        teams={teams.map((t) => ({ id: t.id, project_code: t.project_code, team_name: t.team_name }))}
      />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-10 sm:py-8">{children}</main>
    </PageShell>
  );
}
