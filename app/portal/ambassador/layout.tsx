import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageShell } from "@/components/page-shell";
import { AmbassadorSidebar } from "@/components/ambassador-sidebar";
import { getChiefAmbassadorTeams } from "@/lib/chief-ambassador/teams";
import { PushNotificationPrompt } from "@/components/push-notification-prompt";

export default async function AmbassadorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: staff } = await supabase
    .from("staff_profiles")
    .select("full_name, role, head_title")
    .eq("id", user.id)
    .maybeSingle();

  // Guard: Chief Ambassadors, Ambassadors, and Heads all log in and land
  // here — same portal, same URL, as before. A Chief Ambassador's Phase 3
  // loop content (their own assigned teams, read-only overview, chat) is
  // gated by role inside this shared layout/sidebar instead of living at a
  // separate destination.
  if (!staff || !["chief_ambassador", "ambassador", "head"].includes(staff.role)) {
    redirect("/dashboard");
  }

  // phase_number 3 is internally "Phase 3.1 – Mentorship" (see
  // DISPLAY_LABEL in components/secretary/phase-engine-panel.tsx) — the
  // Secretary flips this Open/Closed from the Phase Engine panel when
  // mentorship actually begins. Until then, the sidebar shows the section
  // but not its links, and the phase-3 route group itself blocks direct
  // navigation too (see app/portal/ambassador/phase-3/layout.tsx).
  const { data: phase3Settings } = await supabase
    .from("phase_settings")
    .select("is_open")
    .eq("phase_number", 3)
    .maybeSingle();
  const phase3Open = phase3Settings?.is_open ?? false;

  // Only a Chief Ambassador has their own Phase 3 loop teams to list in the
  // sidebar — for Ambassador/Head this stays empty and unused.
  const chiefAmbassadorTeams =
    staff.role === "chief_ambassador"
      ? (await getChiefAmbassadorTeams(supabase)).map((t) => ({
          id: t.id,
          project_code: t.project_code,
          team_name: t.team_name,
        }))
      : [];

  return (
    <PageShell particles={false} theme="v0" scene3d className="flex min-h-screen flex-col sm:flex-row">
      <AmbassadorSidebar
        name={staff.full_name}
        roleLabel={staff.head_title || staff.role.replace("_", " ")}
        role={staff.role}
        phase3Open={phase3Open}
        chiefAmbassadorTeams={chiefAmbassadorTeams}
      />
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-10 sm:py-8">{children}</main>
      <PushNotificationPrompt />
    </PageShell>
  );
}
