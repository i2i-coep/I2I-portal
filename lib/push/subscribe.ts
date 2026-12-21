// Enables browser push notifications for the current logged-in user.
// Must be called from a user gesture (a button click) -- Safari in
// particular refuses Notification.requestPermission() otherwise, and it's
// generally considered rude to prompt on page load regardless.
//
// iOS Safari only supports this once the site has been "Added to Home
// Screen" (installed as a PWA) -- a permission request from a plain Safari
// tab on iPhone/iPad will fail even with everything else configured
// correctly. Desktop Chrome/Firefox/Edge and Android Chrome all work from a
// normal browser tab.
export type PushEnableResult = "granted" | "denied" | "unsupported" | "error";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export async function enablePushNotifications(): Promise<PushEnableResult> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidPublicKey) {
    console.error("Push notifications not configured: NEXT_PUBLIC_VAPID_PUBLIC_KEY is missing.");
    return "unsupported";
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return "denied";

    const registration = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;

    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
      }));

    const json = subscription.toJSON();
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
    });
    if (!res.ok) throw new Error(`Subscribe request failed (${res.status})`);

    return "granted";
  } catch (err) {
    console.error("Failed to enable push notifications:", err);
    return "error";
  }
}

export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}
