import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchNotification } from "@/lib/notifications";

// Allow the full batch to run in one request instead of timing out partway
// through ~70 sequential email sends.
export const maxDuration = 60;

// Fallback only: lastname_<first 4 of email>, lowercased, derived by
// splitting full_name on whitespace. This is an approximation — it breaks
// whenever the original "First Name" column had more than one word (common
// with Indian names, e.g. "Vedika Pankaj" + "Surwade") — so whenever this
// path runs we also force-set the real auth password to match what we send,
// rather than hoping the guess matches whatever was set at import time.
function makeStaffPassword(fullName: string, email: string): string {
  const parts = fullName.trim().split(/\s+/);
  const lastName = parts.slice(1).join(" ") || parts[0];
  const cleanLast = lastName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const localPart = email.split("@")[0] ?? "";
  const cleanLocal = localPart.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4);
  return `${cleanLast}_${cleanLocal}`;
}

type Result = { id: string; full_name: string; email: string; status: "sent" | "error"; error?: string };

async function sendOne(
  admin: ReturnType<typeof createAdminClient>,
  mentor: { id: string; full_name: string; email: string }
): Promise<Result> {
  try {
    // The oldest queue row for this mentor — regardless of status — is the
    // one written at account-creation time, with the exact password that
    // was actually set on the auth account. Reusing it (even if it was
    // already marked "sent" by an earlier manual send or cron drain) is
    // always correct; recomputing from full_name is only a last resort.
    const { data: existing } = await admin
      .from("notification_queue")
      .select("id, type, channel, recipient_email, recipient_phone, payload")
      .eq("staff_id", mentor.id)
      .eq("type", "staff_account_created")
      .eq("channel", "email")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (existing) {
      await dispatchNotification(existing, admin);
      await admin
        .from("notification_queue")
        .update({ status: "sent", sent_at: new Date().toISOString(), error: null })
        .eq("id", existing.id);
      return { id: mentor.id, full_name: mentor.full_name, email: mentor.email, status: "sent" };
    }

    // Nothing was ever queued for this mentor — recompute a password AND
    // force-set it on the actual auth account, so the email we send is
    // guaranteed to match what will actually log them in.
    const password = makeStaffPassword(mentor.full_name, mentor.email);
    const { error: pwErr } = await admin.auth.admin.updateUserById(mentor.id, { password });
    if (pwErr) throw new Error(`Couldn't set a password for this account: ${pwErr.message}`);

    const payload = {
      full_name: mentor.full_name,
      role_label: "Mentor",
      login_email: mentor.email,
      login_password: password,
    };
    await dispatchNotification(
      { id: "", type: "staff_account_created", channel: "email", recipient_email: mentor.email, recipient_phone: null, payload },
      admin
    );
    await admin.from("notification_queue").insert({
      type: "staff_account_created",
      channel: "email",
      staff_id: mentor.id,
      recipient_email: mentor.email,
      payload,
      status: "sent",
      sent_at: new Date().toISOString(),
    });
    return { id: mentor.id, full_name: mentor.full_name, email: mentor.email, status: "sent" };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    return { id: mentor.id, full_name: mentor.full_name, email: mentor.email, status: "error", error: message };
  }
}

export async function POST() {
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
      return NextResponse.json({ error: "Only the Secretary can send emails directly" }, { status: 403 });
    }

    const admin = createAdminClient();
    const { data: mentors, error: mentorsErr } = await admin
      .from("staff_profiles")
      .select("id, full_name, email")
      .eq("role", "mentor")
      .eq("is_active", true)
      .order("full_name", { ascending: true });

    if (mentorsErr) {
      console.error("Send all mentor credentials: lookup failed:", mentorsErr);
      return NextResponse.json({ error: "Couldn't read the mentor list." }, { status: 500 });
    }
    if (!mentors || mentors.length === 0) {
      return NextResponse.json({ error: "No active mentor accounts found." }, { status: 404 });
    }

    // Send in small concurrent batches — fast enough to clear ~70 emails
    // well inside the function timeout, gentle enough not to trip the email
    // provider's own rate limits.
    const BATCH_SIZE = 5;
    const results: Result[] = [];
    for (let i = 0; i < mentors.length; i += BATCH_SIZE) {
      const batch = mentors.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(batch.map((m) => sendOne(admin, m)));
      results.push(...batchResults);
    }

    const sent = results.filter((r) => r.status === "sent").length;
    const failed = results.filter((r) => r.status === "error");

    await admin.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: "Secretary",
      action: "bulk_mentor_credentials_sent",
      target_type: "staff_profiles",
      target_id: null,
      details: { sent, failed: failed.length, total: mentors.length },
    });

    return NextResponse.json({
      total: mentors.length,
      sent,
      failed: failed.length,
      results,
      message: `Sent ${sent}/${mentors.length} mentor login emails${failed.length ? ` — ${failed.length} failed` : ""}.`,
    });
  } catch (err) {
    console.error("Send all mentor credentials failed:", err);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
