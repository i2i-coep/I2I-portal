"use client";

import { useEffect, useState } from "react";
import { enablePushNotifications, getNotificationPermission } from "@/lib/push/subscribe";

// A persistent way to turn on notifications from the sidebar, for anyone
// who missed, dismissed, or declined the one-time PushNotificationPrompt
// banner -- that banner never reappears on its own once a decision (or a
// dismissal) is recorded, so without this there was no way back to it
// short of digging through the browser's own site settings.
export function NotificationSettingsButton({ className = "" }: { className?: string }) {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported" | null>(null);
  const [enabling, setEnabling] = useState(false);

  useEffect(() => {
    setPermission(getNotificationPermission());
  }, []);

  async function enable() {
    setEnabling(true);
    const outcome = await enablePushNotifications();
    setEnabling(false);
    setPermission(outcome === "granted" ? "granted" : outcome === "denied" ? "denied" : getNotificationPermission());
  }

  if (permission === null || permission === "unsupported") return null;

  if (permission === "granted") {
    return <p className={`${className} text-ink-light`}>🔔 Notifications are on</p>;
  }

  if (permission === "denied") {
    return (
      <p className={`${className} text-ink-light`} title="Blocked in your browser's site settings for this page">
        🔕 Notifications blocked — allow them from your browser&apos;s site settings, then reload
      </p>
    );
  }

  return (
    <button onClick={enable} disabled={enabling} className={className}>
      {enabling ? "Enabling notifications..." : "🔔 Enable notifications"}
    </button>
  );
}
