import { createClient } from "@/lib/supabase/server";
import { getChiefAmbassadorTeams } from "@/lib/chief-ambassador/teams";
import { TeamScoringRecords } from "@/components/mentorship/team-scoring-records";
import { TimelinePlanView } from "@/components/mentorship/timeline-plan-view";
import { MeetingsPanel } from "@/components/mentorship/meetings-panel";

function ContactCard({
  label,
  contact,
}: {
  label: string;
  contact: { full_name: string; email: string; phone: string; company_email?: string | null } | null;
}) {
  return (
    <div className="rounded-xl border border-line bg-paper p-4">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      {contact ? (
        <>
          <p className="mt-1 text-sm font-semibold text-ink">{contact.full_name}</p>
          <p className="text-xs text-ink-light">{contact.email}</p>
          {contact.company_email && <p className="text-xs text-ink-light">{contact.company_email}</p>}
          <p className="text-xs text-ink-light">{contact.phone}</p>
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">Not assigned yet.</p>
      )}
    </div>
  );
}

export default async function ChiefAmbassadorTeamOverview({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const supabase = await createClient();
  const teams = await getChiefAmbassadorTeams(supabase);
  const team = teams.find((t) => t.id === teamId);
  if (!team) return null;

  const { data: meetingsRaw } = await supabase
    .from("meetings")
    .select(
      "id, team_id, meeting_type, meeting_date, mentor_score, mentor_comment, score_criterion_1, score_criterion_2, score_criterion_3, score_criterion_4, score_criterion_5, ambassador_score, members_present, minutes_notes, ambassador_score_criterion_1, ambassador_score_criterion_2, ambassador_score_criterion_3, ambassador_score_criterion_4, ambassador_score_criterion_5"
    )
    .eq("team_id", teamId);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 rounded-2xl border border-line bg-surface p-6 sm:grid-cols-4">
        <div>
          <p className="text-xs uppercase text-muted">Sector</p>
          <p className="mt-1 text-sm font-medium text-ink">{team.college_name}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-muted">City / State</p>
          <p className="mt-1 text-sm font-medium text-ink">
            {team.city}, {team.state}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase text-muted">Team Size</p>
          <p className="mt-1 text-sm font-medium text-ink">{team.team_size}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-muted">Approved Funding</p>
          <p className="mt-1 font-display text-lg font-bold text-marigold">
            {team.amount_approved != null ? `₹${team.amount_approved}` : "Pending"}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <ContactCard
          label="Team Leader"
          contact={{ full_name: team.leader_name, email: team.leader_email, phone: team.leader_phone }}
        />
        <ContactCard label="Mentor" contact={team.mentor} />
        <ContactCard label="Ambassador" contact={team.ambassador} />
      </div>

      <div>
        <h2 className="font-display text-lg font-bold text-ink">Meetings</h2>
        <p className="mt-1 text-sm text-muted">
          Suggest a time or schedule a meet yourself — as backup, in case the Ambassador isn&apos;t around to run it.
        </p>
        <div className="mt-4">
          <MeetingsPanel teamId={team.id} role="chief_ambassador" />
        </div>
      </div>

      <div>
        <h2 className="font-display text-lg font-bold text-ink">Scoring Records</h2>
        <p className="mt-1 text-sm text-muted">Every week, both the mentor&apos;s and the ambassador&apos;s scoring — read-only.</p>
        <div className="mt-4">
          <TeamScoringRecords team={team} teamMeetings={meetingsRaw ?? []} />
        </div>
      </div>

      <div>
        <h2 className="font-display text-lg font-bold text-ink">Timeline Plan</h2>
        <div className="mt-4">
          <TimelinePlanView teamId={team.id} readOnly />
        </div>
      </div>
    </div>
  );
}
