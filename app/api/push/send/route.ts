import { NextResponse } from "next/server";
import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

// Called by the database (database/55_push_subscriptions.sql's pg_net
// trigger) the instant a row lands in in_app_notifications -- never called
// directly by a browser. Authenticated by a shared secret, not a user
// session, since Postgres has no user to be logged in as here.
//
// Resolves where a click on the push toast should land the SAME way
// components/notification-bell.tsx does client-side, just re-implemented
// here since this runs with no browser/React context: a participant is a
// team's leader_auth_id, every other recipient is a staff member whose role
// decides the destination.
function resolveUrl(role: string | null, type: string, teamId: string | null): string | null {
  if (!teamId) return null;
  const isMeeting = type === "meeting_raised";
  switch (role) {
    case null:
      // No staff_profiles row -- this recipient is a participant (team leader).
      return isMeeting ? "/portal/participant/phase-3/meets" : "/portal/participant/phase-3/chat";
    case "mentor":
      return isMeeting ? `/portal/mentor/meets?team=${teamId}` : `/portal/mentor/chat?team=${teamId}`;
    case "ambassador":
      return isMeeting ? `/portal/ambassador/phase-3/meets?team=${teamId}` : `/portal/ambassador/phase-3/chat?team=${teamId}`;
    case "chief_ambassador":
      return isMeeting ? `/portal/ambassador/oversight/teams/${teamId}` : `/portal/ambassador/oversight/teams/${teamId}/chat`;
    default:
      return null;
  }
}

export async function POST(request: Request) {
  const secret = request.headers.get("x-push-secret");
  if (!secret || secret !== process.env.PUSH_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  const vapidSubject = process.env.VAPID_SUBJECT;
  if (!vapidPublic || !vapidPrivate || !vapidSubject) {
    console.error("Push send skipped: VAPID env vars not configured.");
    return NextResponse.json({ error: "Push not configured" }, { status: 503 });
  }
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const body = await request.json().catch(() => null);
  const recipientAuthId: string | undefined = body?.recipient_auth_id;
  const type: string = body?.type ?? "";
  const title: string = body?.title ?? "I2I Portal";
  const notificationBody: string | null = body?.body ?? null;
  const teamId: string | null = body?.team_id ?? null;
  if (!recipientAuthId) {
    return NextResponse.json({ error: "Missing recipient_auth_id" }, { status: 400 });
  }

  const admin = createAdminClient();

  const [{ data: subs }, { data: staff }] = await Promise.all([
    admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_auth_id", recipientAuthId),
    admin.from("staff_profiles").select("role").eq("id", recipientAuthId).maybeSingle(),
  ]);

  if (!subs || subs.length === 0) {
    return NextResponse.json({ ok: true, sent: 0 });
  }

  const url = resolveUrl(staff?.role ?? null, type, teamId);
  const payload = JSON.stringify({ title, body: notificationBody ?? "", url: url ?? "/" });

  let sent = 0;
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          // Subscription expired or was revoked on the device -- stop
          // trying it instead of failing on every future notification.
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        } else {
          console.error("Push send failed:", err);
        }
      }
    })
  );

  return NextResponse.json({ ok: true, sent });
}
