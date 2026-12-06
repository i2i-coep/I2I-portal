import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20MB — this is a spreadsheet, not a media file

function normalizeDecision(raw: unknown): "accept" | "reject" | null {
  if (raw == null) return null;
  const v = String(raw).trim().toLowerCase();
  if (["accept", "accepted", "yes", "approve", "approved", "shortlist", "shortlisted", "eligible"].includes(v))
    return "accept";
  if (["reject", "rejected", "no", "decline", "declined"].includes(v)) return "reject";
  return null;
}

// Same yes/no vocabulary as normalizeDecision, for the optional mentoring
// column — kept separate since a sheet's mentoring word choice shouldn't
// need to match its decision word choice.
function normalizeYesNo(raw: unknown): boolean | null {
  if (raw == null) return null;
  const v = String(raw).trim().toLowerCase();
  if (["yes", "y", "true", "1", "accept", "accepted"].includes(v)) return true;
  if (["no", "n", "false", "0", "reject", "rejected"].includes(v)) return false;
  return null;
}

function findColumn(headerRow: ExcelJS.Row, ...names: string[]): number | null {
  let found: number | null = null;
  headerRow.eachCell((cell, colNumber) => {
    const text = String(cell.value ?? "").trim().toLowerCase();
    if (names.some((n) => n.toLowerCase() === text)) found = colNumber;
  });
  return found;
}

export async function POST(request: Request) {
  try {
    const authed = await createClient();
    const {
      data: { user },
    } = await authed.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    const { data: staff } = await authed
      .from("staff_profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (!staff || staff.role !== "secretary") {
      return NextResponse.json({ error: "Only the Secretary can import decisions" }, { status: 403 });
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No file received. Attach the reviewed .xlsx file." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File is too large — is this the right spreadsheet?" }, { status: 400 });
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(await file.arrayBuffer());
    } catch (err) {
      console.error("Phase 1 decisions import: failed to parse workbook:", err);
      return NextResponse.json(
        { error: "Couldn't read this file as an Excel spreadsheet. Make sure it's the .xlsx exported from this portal." },
        { status: 400 }
      );
    }

    const sheet = workbook.worksheets.find((s) => {
      const headerRow = s.getRow(1);
      return findColumn(headerRow, "Project Code") && findColumn(headerRow, "Decision");
    });
    if (!sheet) {
      return NextResponse.json(
        { error: 'No sheet with "Project Code" and "Decision" columns was found. Upload the spreadsheet as downloaded from this portal.' },
        { status: 400 }
      );
    }

    const headerRow = sheet.getRow(1);
    const codeCol = findColumn(headerRow, "Project Code")!;
    const decisionCol = findColumn(headerRow, "Decision")!;
    // Optional: a sheet that already tracks per-team mentorship need (the
    // Secretary's own data, collected independently of what a team later
    // answers in their own Phase 3.0 form) can set mentor_requested in the
    // same upload as the accept/reject decision — no separate step needed.
    const mentoringCol = findColumn(headerRow, "Mentoring", "Mentor Requested", "Needs Mentor", "Mentor");

    const decisionByCode = new Map<string, "accept" | "reject">();
    const mentoringByCode = new Map<string, boolean>();
    let unrecognizedCount = 0;

    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const codeRaw = row.getCell(codeCol).value;
      const code = codeRaw != null ? String(codeRaw).trim().toUpperCase() : "";
      if (!code || code === "PENDING") return;

      const decisionRaw = row.getCell(decisionCol).value;
      if (decisionRaw == null || String(decisionRaw).trim() === "") return; // blank — no decision yet, skip silently
      const decision = normalizeDecision(decisionRaw);
      if (!decision) {
        unrecognizedCount++;
        return;
      }
      decisionByCode.set(code, decision);

      if (mentoringCol) {
        const mentoring = normalizeYesNo(row.getCell(mentoringCol).value);
        if (mentoring != null) mentoringByCode.set(code, mentoring);
      }
    });

    if (decisionByCode.size === 0) {
      return NextResponse.json({
        accepted: 0,
        rejected: 0,
        alreadyDecided: 0,
        notFound: [],
        unrecognizedDecisions: unrecognizedCount,
        message: "No Accept/Reject decisions were found to apply — every decision cell was blank.",
      });
    }

    const admin = createAdminClient();

    const codes = Array.from(decisionByCode.keys());
    const { data: matchedTeams, error: matchErr } = await admin
      .from("teams")
      .select("id, project_code, status")
      .in("project_code", codes);
    if (matchErr) {
      console.error("Phase 1 decisions import: team lookup failed:", matchErr);
      return NextResponse.json({ error: "Couldn't look up teams. Try again." }, { status: 500 });
    }

    const notFound = codes.filter((c) => !(matchedTeams ?? []).some((t) => t.project_code === c));

    // Only apply to teams still awaiting a Phase 1 decision — stops a
    // stale or duplicate upload from reverting a team that's since moved
    // on (already shortlisted into Phase 2, or already rejected).
    const eligible = (matchedTeams ?? []).filter((t) => ["registered", "under_review"].includes(t.status));
    const alreadyDecided = (matchedTeams ?? []).length - eligible.length;

    const acceptIds = eligible.filter((t) => decisionByCode.get(t.project_code!) === "accept").map((t) => t.id);
    const rejectIds = eligible.filter((t) => decisionByCode.get(t.project_code!) === "reject").map((t) => t.id);

    if (acceptIds.length > 0) {
      const { error } = await admin.from("teams").update({ status: "shortlisted_phase2" }).in("id", acceptIds);
      if (error) throw error;
    }
    if (rejectIds.length > 0) {
      const { error } = await admin.from("teams").update({ status: "rejected" }).in("id", rejectIds);
      if (error) throw error;
    }

    // Only meaningful for teams that have (or already had, from an earlier
    // decisions upload) moved on to Phase 3 — a mentoring value for a
    // rejected team has nowhere to apply. Deliberately NOT limited to
    // acceptIds (teams accepted in *this* run only): a Secretary who already
    // uploaded the accept/reject decisions separately, before this column
    // existed or in a sheet that didn't carry it, can re-upload just the
    // mentoring data afterwards and have it still apply to those
    // already-shortlisted teams.
    const PHASE3_PLUS_STATUSES = ["shortlisted_phase2", "shortlisted_phase3", "funded", "completed"];
    let mentorSet = 0;
    if (mentoringByCode.size > 0) {
      const onPhase3Track = (matchedTeams ?? []).filter(
        (t) => acceptIds.includes(t.id) || PHASE3_PLUS_STATUSES.includes(t.status)
      );
      const rows = onPhase3Track
        .filter((t) => mentoringByCode.has(t.project_code!))
        .map((t) => ({ team_id: t.id, mentor_requested: mentoringByCode.get(t.project_code!)! }));
      if (rows.length > 0) {
        const { error } = await admin.from("phase2_applications").upsert(rows, { onConflict: "team_id" });
        if (error) throw error;
        mentorSet = rows.length;
      }
    }

    await admin.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: "Secretary",
      action: "phase1_decisions_import",
      target_type: "teams",
      details: {
        accepted: acceptIds.length,
        rejected: rejectIds.length,
        already_decided_skipped: alreadyDecided,
        not_found: notFound,
        unrecognized_decisions: unrecognizedCount,
        mentor_requested_set: mentorSet,
      },
    });

    return NextResponse.json({
      accepted: acceptIds.length,
      rejected: rejectIds.length,
      alreadyDecided,
      notFound,
      unrecognizedDecisions: unrecognizedCount,
      mentorSet,
      message: `Applied ${acceptIds.length + rejectIds.length} decisions${mentorSet > 0 ? `, set mentorship requirement for ${mentorSet} team${mentorSet === 1 ? "" : "s"}` : ""}. Shortlisted teams see their Phase 3 form unlock immediately; not-selected teams can download their certificate right away.`,
    });
  } catch (err) {
    console.error("Phase 1 decisions import failed:", err);
    return NextResponse.json(
      { error: "Import failed partway through — some decisions above the failure point may already be applied. Re-upload to safely retry (already-decided rows are skipped automatically)." },
      { status: 500 }
    );
  }
}
