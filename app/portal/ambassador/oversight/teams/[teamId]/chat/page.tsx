import { createClient } from "@/lib/supabase/server";
import { getChiefAmbassadorTeams } from "@/lib/chief-ambassador/teams";
import { TeamChat } from "@/components/chat/team-chat";

export default async function ChiefAmbassadorTeamChat({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const teams = await getChiefAmbassadorTeams(supabase);
  const team = teams.find((t) => t.id === teamId);
  if (!team) return null;

  const { data: staff } = await supabase.from("staff_profiles").select("full_name").eq("id", user.id).maybeSingle();

  return (
    <div className="h-[calc(100vh-14rem)]">
      <TeamChat
        teamId={team.id}
        currentUserId={user.id}
        currentUserName={staff?.full_name ?? "Chief Ambassador"}
        role="chief_ambassador"
      />
    </div>
  );
}
