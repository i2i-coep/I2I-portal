import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailTemplate, renderCustomTemplate } from "@/lib/notifications/templates";

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC9741B" } };

// Same fallback scheme as the send routes — only used when no queued
// welcome email exists at all for a mentor, in which case the account's
// real password is force-reset to this value (see below) so the exported
// text is always guaranteed to actually work.
function makeStaffPassword(fullName: string, email: string): string {
  const parts = fullName.trim().split(/\s+/);
  const lastName = parts.slice(1).join(" ") || parts[0];
  const cleanLast = lastName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const localPart = email.split("@")[0] ?? "";
  const cleanLocal = localPart.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4);
  return `${cleanLast}_${cleanLocal}`;
}

export async function GET() {
  try {
    const authed = await createClient();
    const {
      data: { user },
    } = await authed.auth.getUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    const { data: staff } = await authed.from("staff_profiles").select("role").eq("id", user.id).maybeSingle();
    if (!staff || staff.role !== "secretary") {
      return NextResponse.json({ error: "Only the Secretary can export this data" }, { status: 403 });
    }

    const admin = createAdminClient();

    const { data: mentors, error: mentorsErr } = await admin
      .from("staff_profiles")
      .select("id, full_name, email")
      .eq("role", "mentor")
      .eq("is_active", true)
      .order("full_name", { ascending: true });
    if (mentorsErr) {
      console.error("Mentor credentials export: lookup failed:", mentorsErr);
      return NextResponse.json({ error: "Couldn't read the mentor list." }, { status: 500 });
    }
    if (!mentors || mentors.length === 0) {
      return NextResponse.json({ error: "No active mentor accounts found." }, { status: 404 });
    }

    // One query for every mentor's queued welcome email, then keep the
    // OLDEST row per staff_id — that's the one written at account-creation
    // time with the exact password actually set on the auth account.
    const mentorIds = mentors.map((m) => m.id);
    const { data: queueRows } = await admin
      .from("notification_queue")
      .select("staff_id, payload, created_at")
      .in("staff_id", mentorIds)
      .eq("type", "staff_account_created")
      .eq("channel", "email")
      .order("created_at", { ascending: true });

    const oldestByStaffId = new Map<string, Record<string, unknown>>();
    for (const row of queueRows ?? []) {
      if (!oldestByStaffId.has(row.staff_id)) oldestByStaffId.set(row.staff_id, row.payload as Record<string, unknown>);
    }

    // Template override, resolved once (same lookup dispatchNotification does).
    const { data: override } = await admin
      .from("email_templates")
      .select("subject, body")
      .eq("notification_type", "staff_account_created")
      .maybeSingle();

    const rows: { full_name: string; email: string; password: string; subject: string; body: string }[] = [];

    for (const mentor of mentors) {
      let password: string;
      const existingPayload = oldestByStaffId.get(mentor.id);
      if (existingPayload && typeof existingPayload.login_password === "string") {
        password = existingPayload.login_password;
      } else {
        // Nothing was ever queued — recompute AND force-set the real auth
        // password so this export is guaranteed to match, rather than
        // exporting an unverifiable guess. Also record it in the queue (as
        // the send routes already do) so a later re-run of this same
        // export reuses this exact value instead of recomputing from
        // full_name again -- if full_name is ever edited afterward (e.g. a
        // spelling fix), re-deriving the password would silently reset the
        // account to a DIFFERENT value than what was already handed out,
        // breaking a login that used to work.
        password = makeStaffPassword(mentor.full_name, mentor.email);
        const { error: pwErr } = await admin.auth.admin.updateUserById(mentor.id, { password });
        if (pwErr) {
          console.error(`Mentor credentials export: couldn't reset password for ${mentor.email}:`, pwErr);
        } else {
          await admin.from("notification_queue").insert({
            type: "staff_account_created",
            channel: "email",
            staff_id: mentor.id,
            recipient_email: mentor.email,
            payload: { full_name: mentor.full_name, role_label: "Mentor", login_email: mentor.email, login_password: password },
            status: "sent",
            sent_at: new Date().toISOString(),
          });
        }
      }

      const payload = {
        full_name: mentor.full_name,
        role_label: "Mentor",
        login_email: mentor.email,
        login_password: password,
      };
      const { subject, body } = override
        ? renderCustomTemplate(override.subject, override.body, { site_url: process.env.NEXT_PUBLIC_SITE_URL, ...payload })
        : emailTemplate("staff_account_created", payload);

      rows.push({ full_name: mentor.full_name, email: mentor.email, password, subject, body });
    }

    await admin.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: "Secretary",
      action: "mentor_credentials_exported",
      target_type: "staff_profiles",
      details: { count: rows.length },
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "I2I Portal";
    workbook.created = new Date();

    const sheet = workbook.addWorksheet("Mentor Login Credentials");
    sheet.columns = [
      { header: "Mentor Name", key: "full_name", width: 24 },
      { header: "Send To (Email)", key: "email", width: 28 },
      { header: "Login Email", key: "login_email", width: 28 },
      { header: "Password", key: "password", width: 18 },
      { header: "Email Subject", key: "subject", width: 40 },
      { header: "Email Body (copy-paste this)", key: "body", width: 80 },
    ];
    sheet.getRow(1).eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { vertical: "middle", wrapText: true };
    });
    sheet.getRow(1).height = 20;
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = { from: "A1", to: "F1" };

    for (const r of rows) {
      const row = sheet.addRow({
        full_name: r.full_name,
        email: r.email,
        login_email: r.email,
        password: r.password,
        subject: r.subject,
        body: r.body,
      });
      row.getCell("body").alignment = { wrapText: true, vertical: "top" };
      row.getCell("subject").alignment = { wrapText: true, vertical: "top" };
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `i2i-mentor-login-credentials-${new Date().toISOString().slice(0, 10)}.xlsx`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    console.error("Mentor credentials export failed:", err);
    return NextResponse.json({ error: "Export failed unexpectedly. Try again." }, { status: 500 });
  }
}
