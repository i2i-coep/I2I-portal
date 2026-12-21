"use client";

import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { enablePushNotifications, getNotificationPermission } from "@/lib/push/subscribe";

const DISMISS_KEY = "i2i_push_prompt_dismissed";

// A small, dismissible bottom-corner banner offering to turn on browser/
// device push notifications -- shown once per portal session until the
// person either enables them, denies the browser prompt, or dismisses it
// (remembered in localStorage so it doesn't nag on every page load).
export function PushNotificationPrompt() {
  const [visible, setVisible] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    const permission = getNotificationPermission();
    if (permission !== "default") return; // already granted, denied, or unsupported
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      // Private-window/blocked storage -- just show the prompt rather than crash.
    }
    if (!dismissed) setVisible(true);
  }, []);

  function dismiss() {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore -- worst case the banner reappears next visit.
    }
  }

  async function enable() {
    setEnabling(true);
    const outcome = await enablePushNotifications();
    setEnabling(false);
    if (outcome === "granted") {
      setResult("Notifications are on.");
      setTimeout(() => setVisible(false), 2000);
    } else if (outcome === "denied") {
      setResult("Blocked — you can turn this on later from your browser's site settings.");
    } else {
      setResult("Couldn't turn this on right now.");
    }
  }

  if (!visible) return null;

  return (
    <div className="fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-line bg-surface p-4 shadow-xl sm:w-auto">
      <div className="flex items-start gap-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-marigold/15 text-marigold">
          <Bell className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">Get notified instantly</p>
          <p className="mt-0.5 text-xs text-muted">
            {result ?? "Turn on notifications to hear about new messages and meetings the moment they happen."}
          </p>
          {!result && (
            <div className="mt-2.5 flex gap-2">
              <button
                onClick={enable}
                disabled={enabling}
                className="rounded-lg bg-marigold px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-60"
              >
                {enabling ? "Enabling..." : "Enable notifications"}
              </button>
              <button
                onClick={dismiss}
                className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink-light"
              >
                Not now
              </button>
            </div>
          )}
        </div>
        <button onClick={dismiss} aria-label="Dismiss" className="shrink-0 text-muted hover:text-ink">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
