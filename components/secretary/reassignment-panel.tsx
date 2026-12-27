"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type RoleKey = "mentor" | "ambassador" | "chief_ambassador";

type AssignedTeam = {
  id: string;
  project_code: string | null;
  team_name: string;
  mentor: { staff_id: string; full_name: string } | null;
  ambassador: { staff_id: string; full_name: string } | null;
  chief_ambassador: { staff_id: string; full_name: string } | null;
};

type StaffCapacity = { staff_id: string; full_name: string; role: string; current_projects: number; remaining_capacity: number };

const ROLES: RoleKey[] = ["mentor", "ambassador", "chief_ambassador"];
const CAP_BY_ROLE: Record<RoleKey, number> = { mentor: 2, ambassador: 2, chief_ambassador: 30 };
const ROLE_LABEL: Record<RoleKey, string> = {
  mentor: "Mentor",
  ambassador: "Ambassador",
  chief_ambassador: "Chief Ambassador",
};

export function ReassignmentPanel({ assignedTeams }: { assignedTeams: AssignedTeam[] }) {
  const [mentors, setMentors] = useState<StaffCapacity[]>([]);
  const [ambassadors, setAmbassadors] = useState<StaffCapacity[]>([]);
  const [chiefAmbassadors, setChiefAmbassadors] = useState<StaffCapacity[]>([]);
  const [teams, setTeams] = useState(assignedTeams);
  const [editing, setEditing] = useState<{ teamId: string; role: RoleKey } | null>(null);
  const [newStaffId, setNewStaffId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("staff_assignment_capacity")
      .select("staff_id, full_name, role, current_projects, remaining_capacity")
      .then(({ data }) => {
        setMentors((data ?? []).filter((s) => s.role === "mentor"));
        setAmbassadors((data ?? []).filter((s) => s.role === "ambassador"));
        setChiefAmbassadors((data ?? []).filter((s) => s.role === "chief_ambassador"));
      });
  }, []);

  function poolFor(role: RoleKey) {
    return role === "mentor" ? mentors : role === "ambassador" ? ambassadors : chiefAmbassadors;
  }

  function startEditing(teamId: string, role: RoleKey) {
    setEditing({ teamId, role });
    setNewStaffId("");
    setError(null);
  }

  async function logChange(action: string, teamId: string, details: Record<string, unknown>) {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    await supabase.from("audit_logs").insert({
      actor_id: user?.id ?? null,
      actor_name: "Secretary",
      action,
      target_type: "team",
      target_id: teamId,
      details,
    });
  }

  async function confirmReassign() {
    if (!editing || !newStaffId) return;
    setSaving(true);
    setError(null);
    const supabase = createClient();
    const team = teams.find((t) => t.id === editing.teamId);
    const oldStaffId = team?.[editing.role]?.staff_id;

    if (oldStaffId === newStaffId) {
      setEditing(null);
      setSaving(false);
      return;
    }

    // The capacity-cap and role-sanity trigger on project_assignments only
    // fires on INSERT — and the (team_id, assignment_role) unique
    // constraint means the new row can't coexist with the old one — so the
    // old row has to go first, then the new one is re-validated properly
    // via a fresh insert rather than an in-place UPDATE that would skip
    // those checks entirely.
    const { error: deleteErr } = await supabase
      .from("project_assignments")
      .delete()
      .eq("team_id", editing.teamId)
      .eq("assignment_role", editing.role);
    if (deleteErr) {
      setError(deleteErr.message);
      setSaving(false);
      return;
    }

    const { error: insertErr } = await supabase
      .from("project_assignments")
      .insert({ team_id: editing.teamId, staff_id: newStaffId, assignment_role: editing.role });
    if (insertErr) {
      setError(`Removed the previous ${ROLE_LABEL[editing.role]}, but assigning the new one failed: ${insertErr.message}. This team currently has no ${ROLE_LABEL[editing.role]} — try again.`);
      setSaving(false);
      return;
    }

    const newStaff = poolFor(editing.role).find((s) => s.staff_id === newStaffId);
    await logChange(`${editing.role}_reassigned`, editing.teamId, {
      from_staff_id: oldStaffId ?? null,
      to_staff_id: newStaffId,
    });

    setTeams((prev) =>
      prev.map((t) =>
        t.id === editing.teamId
          ? { ...t, [editing.role]: { staff_id: newStaffId, full_name: newStaff?.full_name ?? "—" } }
          : t
      )
    );
    setEditing(null);
    setNewStaffId("");
    setSaving(false);
  }

  async function removeAssignment(teamId: string, role: RoleKey) {
    setSaving(true);
    setError(null);
    const supabase = createClient();
    const team = teams.find((t) => t.id === teamId);
    const oldStaffId = team?.[role]?.staff_id;

    const { error: deleteErr } = await supabase
      .from("project_assignments")
      .delete()
      .eq("team_id", teamId)
      .eq("assignment_role", role);
    if (deleteErr) {
      setError(deleteErr.message);
      setSaving(false);
      return;
    }

    await logChange(`${role}_unassigned`, teamId, { from_staff_id: oldStaffId ?? null });
    setTeams((prev) => prev.map((t) => (t.id === teamId ? { ...t, [role]: null } : t)));
    setSaving(false);
  }

  if (teams.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-line bg-surface px-5 py-6 text-center text-sm text-muted">
        No teams have a mentor/ambassador/chief ambassador assigned yet.
      </p>
    );
  }

  const needle = query.trim().toLowerCase();
  const filteredTeams = teams.filter((t) => {
    if (!needle) return true;
    const haystack = [t.project_code, t.team_name, t.mentor?.full_name, t.ambassador?.full_name, t.chief_ambassador?.full_name]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });

  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <h3 className="font-display text-base font-semibold text-ink">Reassign or Remove</h3>
      <p className="mt-1 text-xs text-muted">
        Move a team&apos;s mentor, ambassador, or chief ambassador to someone else, or remove the
        assignment entirely (it reappears above, unassigned). Each role&apos;s project cap still
        applies to whoever you reassign it to.
      </p>

      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search by project code, team name, mentor, ambassador, or chief ambassador…"
        className="mt-3 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted"
      />

      {error && (
        <p className="mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          {error}
        </p>
      )}

      {filteredTeams.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line bg-paper px-5 py-6 text-center text-sm text-muted">
          No teams match &quot;{query}&quot;.
        </p>
      ) : (
      <div className="mt-4 space-y-2">
        {filteredTeams.map((t) => (
          <div key={t.id} className="rounded-xl border border-line bg-paper p-3">
            <p className="text-sm font-semibold text-ink">
              {t.project_code ?? "PENDING"} — {t.team_name}
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {ROLES.map((role) => {
                const current = t[role];
                const isEditingThis = editing?.teamId === t.id && editing.role === role;
                const pool = poolFor(role);
                return (
                  <div key={role} className="rounded-lg border border-line bg-surface p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{ROLE_LABEL[role]}</p>
                    {isEditingThis ? (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <select
                          value={newStaffId}
                          onChange={(e) => setNewStaffId(e.target.value)}
                          className="rounded-md border border-line bg-paper px-2 py-1 text-xs text-ink"
                        >
                          <option value="">Select {ROLE_LABEL[role]}</option>
                          {pool
                            .filter((s) => s.staff_id !== current?.staff_id)
                            .map((s) => (
                              <option key={s.staff_id} value={s.staff_id} disabled={s.remaining_capacity <= 0}>
                                {s.full_name} ({s.current_projects}/{CAP_BY_ROLE[role]})
                              </option>
                            ))}
                        </select>
                        <button
                          onClick={confirmReassign}
                          disabled={saving || !newStaffId}
                          className="rounded-md bg-marigold px-2.5 py-1 text-xs font-semibold text-ink disabled:opacity-50"
                        >
                          {saving ? "Saving..." : "Confirm"}
                        </button>
                        <button onClick={() => setEditing(null)} className="text-xs text-ink-light">
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-sm text-ink">{current?.full_name ?? "Not assigned"}</span>
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => startEditing(t.id, role)}
                            className="rounded-md border border-line px-2 py-0.5 text-[11px] font-medium text-ink-light hover:border-marigold hover:text-marigold"
                          >
                            {current ? "Reassign" : "Assign"}
                          </button>
                          {current && (
                            <button
                              onClick={() => removeAssignment(t.id, role)}
                              disabled={saving}
                              className="rounded-md border border-red-500/30 px-2 py-0.5 text-[11px] font-medium text-red-400 hover:bg-red-500/10"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      )}
    </div>
  );
}
