"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { MeetingScoreModal } from "./meeting-score-modal";
import { AmbassadorScoreModal } from "./ambassador-score-modal";
import { MEETING_TYPES, getCriteriaForMeetingType } from "@/lib/mentorship/meeting-criteria";
import { getAmbassadorCriteriaForMeetingType } from "@/lib/mentorship/ambassador-criteria";
import { formatWeekRange, getCurrentWeekNumber } from "@/lib/mentorship/week-dates";

type Proposal = {
  id: string;
  proposed_date: string;
  proposed_time: string;
  status: "pending" | "accepted" | "declined";
  proposed_by: string;
};

async function sendCounterSuggestion(
  teamId: string,
  oldProposalId: string,
  date: string,
  time: string
) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await supabase.from("meeting_proposals").update({ status: "declined" }).eq("id", oldProposalId);
  await supabase.from("meeting_proposals").insert({
    team_id: teamId,
    proposed_by: user?.id,
    proposed_date: date,
    proposed_time: time,
  });
}

type Meeting = {
  id: string;
  meeting_type: string;
  meeting_date: string;
  meeting_time: string | null;
  meet_link: string | null;
  mentor_confirmed: boolean;
  mentor_score: number | null;
  ambassador_score: number | null;
  members_present: number | null;
  minutes_notes: string | null;
  status: "awaiting_grading" | "completed";
  score_criterion_1: number | null;
  score_criterion_2: number | null;
  score_criterion_3: number | null;
  score_criterion_4: number | null;
  score_criterion_5: number | null;
  ambassador_score_criterion_1: number | null;
  ambassador_score_criterion_2: number | null;
  ambassador_score_criterion_3: number | null;
  ambassador_score_criterion_4: number | null;
  ambassador_score_criterion_5: number | null;
};

function formatWhen(date: string, time: string | null) {
  const d = new Date(`${date}T${time ?? "00:00:00"}`);
  return time
    ? d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : d.toLocaleDateString(undefined, { dateStyle: "medium" });
}

const CAN_SCHEDULE_ROLES = ["ambassador", "chief_ambassador"] as const;
const CAN_RESPOND_ROLES = ["mentor", "participant"] as const;

export function MeetingsPanel({
  teamId,
  role,
}: {
  teamId: string;
  role: "ambassador" | "chief_ambassador" | "mentor" | "participant";
}) {
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [showProposeForm, setShowProposeForm] = useState(false);
  const [proposeDate, setProposeDate] = useState("");
  const [proposeTime, setProposeTime] = useState("");
  const [proposing, setProposing] = useState(false);
  const [raisingProposalId, setRaisingProposalId] = useState<string | null>(null);
  const [scoringMeeting, setScoringMeeting] = useState<Meeting | null>(null);
  const [scoringAmbassadorMeeting, setScoringAmbassadorMeeting] = useState<Meeting | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mentorshipStartsAt, setMentorshipStartsAt] = useState<string | null>(null);
  const [suggestingFor, setSuggestingFor] = useState<string | null>(null);
  const [suggestDate, setSuggestDate] = useState("");
  const [suggestTime, setSuggestTime] = useState("");
  const [suggesting, setSuggesting] = useState(false);

  const canSchedule = CAN_SCHEDULE_ROLES.includes(role as (typeof CAN_SCHEDULE_ROLES)[number]);
  const canRespond = CAN_RESPOND_ROLES.includes(role as (typeof CAN_RESPOND_ROLES)[number]);

  const load = useCallback(async () => {
    const supabase = createClient();
    // Participants must never receive mentor/ambassador scores over the
    // wire, even though the UI below already hides the badges for them --
    // so they go through a column-restricted RPC instead of the full table
    // (see database/53_restrict_participant_meeting_scores.sql).
    const meetingsQuery =
      role === "participant"
        ? supabase.rpc("get_team_meetings_participant_safe", { p_team_id: teamId })
        : supabase
            .from("meetings")
            .select(
              "id, meeting_type, meeting_date, meeting_time, meet_link, mentor_confirmed, mentor_score, ambassador_score, members_present, minutes_notes, status, score_criterion_1, score_criterion_2, score_criterion_3, score_criterion_4, score_criterion_5, ambassador_score_criterion_1, ambassador_score_criterion_2, ambassador_score_criterion_3, ambassador_score_criterion_4, ambassador_score_criterion_5"
            )
            .eq("team_id", teamId)
            .order("meeting_date", { ascending: false });

    const [{ data: p }, { data: m }, { data: phase3Settings }] = await Promise.all([
      supabase
        .from("meeting_proposals")
        .select("id, proposed_date, proposed_time, status, proposed_by")
        .eq("team_id", teamId)
        .order("created_at", { ascending: false }),
      meetingsQuery,
      // phase_number 3 is internally "Phase 3.1 – Mentorship" — the
      // Secretary sets its Scheduled open date from the Phase Engine, which
      // anchors the Week 1-8 date ranges / "current week" banner below.
      supabase.from("phase_settings").select("opens_at").eq("phase_number", 3).maybeSingle(),
    ]);
    setProposals(p ?? []);
    setMeetings(
      ((m ?? []) as Record<string, unknown>[]).map((row) => ({
        id: row.id as string,
        meeting_type: row.meeting_type as string,
        meeting_date: row.meeting_date as string,
        meeting_time: (row.meeting_time as string | null) ?? null,
        meet_link: (row.meet_link as string | null) ?? null,
        mentor_confirmed: Boolean(row.mentor_confirmed),
        mentor_score: (row.mentor_score as number | null) ?? null,
        ambassador_score: (row.ambassador_score as number | null) ?? null,
        members_present: (row.members_present as number | null) ?? null,
        minutes_notes: (row.minutes_notes as string | null) ?? null,
        status: (row.status as Meeting["status"]) ?? "awaiting_grading",
        score_criterion_1: (row.score_criterion_1 as number | null) ?? null,
        score_criterion_2: (row.score_criterion_2 as number | null) ?? null,
        score_criterion_3: (row.score_criterion_3 as number | null) ?? null,
        score_criterion_4: (row.score_criterion_4 as number | null) ?? null,
        score_criterion_5: (row.score_criterion_5 as number | null) ?? null,
        ambassador_score_criterion_1: (row.ambassador_score_criterion_1 as number | null) ?? null,
        ambassador_score_criterion_2: (row.ambassador_score_criterion_2 as number | null) ?? null,
        ambassador_score_criterion_3: (row.ambassador_score_criterion_3 as number | null) ?? null,
        ambassador_score_criterion_4: (row.ambassador_score_criterion_4 as number | null) ?? null,
        ambassador_score_criterion_5: (row.ambassador_score_criterion_5 as number | null) ?? null,
      }))
    );
    setMentorshipStartsAt(phase3Settings?.opens_at ?? null);
    setLoading(false);
  }, [teamId, role]);

  useEffect(() => {
    load();
  }, [load]);

  async function propose() {
    if (!proposeDate || !proposeTime) return;
    setProposing(true);
    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { error: insertErr } = await supabase.from("meeting_proposals").insert({
        team_id: teamId,
        proposed_by: user?.id,
        proposed_date: proposeDate,
        proposed_time: proposeTime,
      });
      if (insertErr) throw insertErr;
      setProposeDate("");
      setProposeTime("");
      setShowProposeForm(false);
      await load();
    } catch (err) {
      console.error("Propose meeting time failed:", err);
      setError("Couldn't send the proposal. Try again.");
    } finally {
      setProposing(false);
    }
  }

  async function respond(proposalId: string, status: "accepted" | "declined") {
    const supabase = createClient();
    const { error: updateErr } = await supabase
      .from("meeting_proposals")
      .update({ status, responded_at: new Date().toISOString() })
      .eq("id", proposalId);
    if (!updateErr) await load();
  }

  async function confirmMeeting(meetingId: string) {
    const supabase = createClient();
    const { error: updateErr } = await supabase
      .from("meetings")
      .update({ mentor_confirmed: true, mentor_confirmed_at: new Date().toISOString() })
      .eq("id", meetingId);
    if (!updateErr) await load();
  }

  const pendingProposals = proposals.filter((p) => p.status === "pending");
  const unraisedProposals = proposals.filter((p) => p.status === "pending" || p.status === "accepted");
  const currentWeek = getCurrentWeekNumber(mentorshipStartsAt);

  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      {currentWeek && mentorshipStartsAt && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-green-500/30 bg-green-500/10 px-3 py-2 text-xs font-medium text-green-400">
          <span className="size-2 shrink-0 animate-pulse rounded-full bg-green-500" />
          Week {currentWeek} is the current mentorship week ({formatWeekRange(mentorshipStartsAt, currentWeek)})
        </div>
      )}
      <div className="flex items-center justify-between">
        <h3 className="font-display text-base font-semibold text-ink">Meetings</h3>
        {canSchedule && (
          <button
            onClick={() => setShowProposeForm((s) => !s)}
            className="text-xs font-medium text-marigold"
          >
            {showProposeForm ? "Cancel" : "+ Suggest a time"}
          </button>
        )}
      </div>

      {showProposeForm && (
        <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-line bg-paper p-3">
          <div>
            <label className="text-[11px] text-muted">Date</label>
            <input
              type="date"
              value={proposeDate}
              onChange={(e) => setProposeDate(e.target.value)}
              className="mt-1 block rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
            />
          </div>
          <div>
            <label className="text-[11px] text-muted">Time</label>
            <input
              type="time"
              value={proposeTime}
              onChange={(e) => setProposeTime(e.target.value)}
              className="mt-1 block rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
            />
          </div>
          <button
            onClick={propose}
            disabled={proposing || !proposeDate || !proposeTime}
            className="rounded-md bg-marigold px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
          >
            {proposing ? "Sending..." : "Send proposal"}
          </button>
        </div>
      )}

      {error && <p className="mt-2 text-xs font-medium text-red-500">{error}</p>}

      {loading ? (
        <p className="mt-3 text-sm text-muted">Loading…</p>
      ) : (
        <>
          {pendingProposals.length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Proposed time — awaiting response</p>
              {pendingProposals.map((p) => (
                <div key={p.id} className="rounded-lg border border-marigold/30 bg-marigold/10 px-3 py-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-ink">{formatWhen(p.proposed_date, p.proposed_time)}</span>
                    {canRespond ? (
                      <div className="flex gap-2">
                        <button
                          onClick={() => respond(p.id, "accepted")}
                          className="rounded-md bg-green-500/20 px-2.5 py-1 text-xs font-semibold text-green-400"
                        >
                          Accept
                        </button>
                        {role === "participant" && (
                          <button
                            onClick={() => respond(p.id, "declined")}
                            className="rounded-md bg-red-500/20 px-2.5 py-1 text-xs font-semibold text-red-400"
                          >
                            Decline
                          </button>
                        )}
                        <button
                          onClick={() => setSuggestingFor(suggestingFor === p.id ? null : p.id)}
                          className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-ink-light"
                        >
                          Suggest different time
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted">Waiting on the team</span>
                    )}
                  </div>
                  {suggestingFor === p.id && (
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      <input
                        type="date"
                        value={suggestDate}
                        onChange={(e) => setSuggestDate(e.target.value)}
                        className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                      />
                      <input
                        type="time"
                        value={suggestTime}
                        onChange={(e) => setSuggestTime(e.target.value)}
                        className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
                      />
                      <button
                        onClick={async () => {
                          if (!suggestDate || !suggestTime) return;
                          setSuggesting(true);
                          await sendCounterSuggestion(teamId, p.id, suggestDate, suggestTime);
                          setSuggesting(false);
                          setSuggestingFor(null);
                          setSuggestDate("");
                          setSuggestTime("");
                          await load();
                        }}
                        disabled={suggesting || !suggestDate || !suggestTime}
                        className="rounded-md bg-marigold px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
                      >
                        {suggesting ? "Sending..." : "Send"}
                      </button>
                      <button
                        onClick={() => setSuggestingFor(null)}
                        className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-ink-light"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {canSchedule && unraisedProposals.length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Schedule the meet</p>
              {unraisedProposals.map((p) => (
                <RaiseMeetingRow
                  key={p.id}
                  teamId={teamId}
                  proposal={p}
                  raising={raisingProposalId === p.id}
                  onRaising={(v) => setRaisingProposalId(v ? p.id : null)}
                  onRaised={load}
                />
              ))}
            </div>
          )}

          {canSchedule && (
            <RaiseMeetingRow teamId={teamId} proposal={null} raising={raisingProposalId === "__ad_hoc"} onRaising={(v) => setRaisingProposalId(v ? "__ad_hoc" : null)} onRaised={load} />
          )}

          <div className="mt-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Scheduled & past meetings</p>
            {meetings.length === 0 ? (
              <p className="text-sm text-muted">No meetings yet.</p>
            ) : (
              meetings.map((m) => (
                <div key={m.id} className="rounded-xl border border-line bg-paper p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">{m.meeting_type}</p>
                      <p className="text-xs text-muted">{formatWhen(m.meeting_date, m.meeting_time)}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {m.mentor_confirmed && (
                        <span className="rounded-full bg-green-500/15 px-2 py-0.5 text-[10px] font-medium text-green-400">
                          Mentor confirmed
                        </span>
                      )}
                      {m.meet_link && (
                        <a
                          href={m.meet_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md bg-marigold px-2.5 py-1 text-xs font-semibold text-ink"
                        >
                          Join Meeting
                        </a>
                      )}
                      {role === "mentor" && !m.mentor_confirmed && (
                        <button
                          onClick={() => confirmMeeting(m.id)}
                          className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-ink-light hover:border-marigold hover:text-marigold"
                        >
                          Confirm (formality)
                        </button>
                      )}
                      {role === "mentor" && m.status !== "completed" && (
                        <button
                          onClick={() => setScoringMeeting(m)}
                          className="rounded-md bg-marigold px-2.5 py-1 text-xs font-semibold text-ink"
                        >
                          Score Meeting
                        </button>
                      )}
                      {role !== "participant" && m.mentor_score != null && (
                        <span className="text-xs font-semibold text-marigold" title="Mentor score">
                          M: {m.mentor_score}/10
                        </span>
                      )}
                      {role === "ambassador" && m.ambassador_score == null && (
                        <button
                          onClick={() => setScoringAmbassadorMeeting(m)}
                          className="rounded-md bg-marigold px-2.5 py-1 text-xs font-semibold text-ink"
                        >
                          Score Meeting
                        </button>
                      )}
                      {role !== "participant" && m.ambassador_score != null && (
                        <span className="text-xs font-semibold text-marigold" title="Ambassador score">
                          A: {m.ambassador_score}/10
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {scoringMeeting && (
        <MeetingScoreModal
          meetingId={scoringMeeting.id}
          meetingLabel={`Score: ${scoringMeeting.meeting_type}`}
          criteria={getCriteriaForMeetingType(scoringMeeting.meeting_type)}
          initialScores={{
            score_criterion_1: scoringMeeting.score_criterion_1,
            score_criterion_2: scoringMeeting.score_criterion_2,
            score_criterion_3: scoringMeeting.score_criterion_3,
            score_criterion_4: scoringMeeting.score_criterion_4,
            score_criterion_5: scoringMeeting.score_criterion_5,
          }}
          onClose={() => setScoringMeeting(null)}
          onSaved={() => load()}
        />
      )}

      {scoringAmbassadorMeeting && (
        <AmbassadorScoreModal
          meetingId={scoringAmbassadorMeeting.id}
          meetingLabel={`Score: ${scoringAmbassadorMeeting.meeting_type}`}
          criteria={getAmbassadorCriteriaForMeetingType(scoringAmbassadorMeeting.meeting_type)}
          initialScores={{
            ambassador_score_criterion_1: scoringAmbassadorMeeting.ambassador_score_criterion_1,
            ambassador_score_criterion_2: scoringAmbassadorMeeting.ambassador_score_criterion_2,
            ambassador_score_criterion_3: scoringAmbassadorMeeting.ambassador_score_criterion_3,
            ambassador_score_criterion_4: scoringAmbassadorMeeting.ambassador_score_criterion_4,
            ambassador_score_criterion_5: scoringAmbassadorMeeting.ambassador_score_criterion_5,
          }}
          initialMembersPresent={scoringAmbassadorMeeting.members_present}
          initialMinutes={scoringAmbassadorMeeting.minutes_notes}
          onClose={() => setScoringAmbassadorMeeting(null)}
          onSaved={() => load()}
        />
      )}
    </div>
  );
}

function RaiseMeetingRow({
  teamId,
  proposal,
  raising,
  onRaising,
  onRaised,
}: {
  teamId: string;
  proposal: Proposal | null;
  raising: boolean;
  onRaising: (v: boolean) => void;
  onRaised: () => void;
}) {
  const [meetingType, setMeetingType] = useState<string>(MEETING_TYPES[0]);
  const [date, setDate] = useState(proposal?.proposed_date ?? "");
  const [time, setTime] = useState(proposal?.proposed_time ?? "");
  const [meetLink, setMeetLink] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function raise() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/raise-meeting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId,
          meetingType,
          meetingDate: date,
          meetingTime: time,
          meetLink,
          proposalId: proposal?.id ?? null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Failed (${res.status})`);
      onRaising(false);
      onRaised();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to raise meeting.");
    } finally {
      setSaving(false);
    }
  }

  if (!raising) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-line bg-paper px-3 py-2.5">
        <span className="text-sm text-ink">
          {proposal ? formatWhen(proposal.proposed_date, proposal.proposed_time) : "Schedule a meet without a prior suggestion"}
        </span>
        <button
          onClick={() => onRaising(true)}
          className="rounded-md bg-marigold px-2.5 py-1 text-xs font-semibold text-ink"
        >
          Schedule
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-marigold/30 bg-paper p-3">
      <div className="flex flex-wrap gap-2">
        <select
          value={meetingType}
          onChange={(e) => setMeetingType(e.target.value)}
          className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
        >
          {MEETING_TYPES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
        />
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          className="rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
        />
      </div>
      <input
        value={meetLink}
        onChange={(e) => setMeetLink(e.target.value)}
        placeholder="Paste the Google Meet link (https://meet.google.com/...)"
        className="w-full rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink"
      />
      {error && <p className="text-xs font-medium text-red-500">{error}</p>}
      <div className="flex gap-2">
        <button
          onClick={raise}
          disabled={saving || !date || !time || !meetLink}
          className="rounded-md bg-marigold px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
        >
          {saving ? "Raising..." : "Confirm & Raise"}
        </button>
        <button
          onClick={() => onRaising(false)}
          className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-ink-light"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
