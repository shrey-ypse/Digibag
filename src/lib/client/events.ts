"use client";

export type TrackableEventName =
  | "app_session_started"
  | "tab_viewed"
  | "link_fetch_attempted"
  | "starter_chip_selected"
  | "goal_deleted"
  | "deposit_undone"
  | "withdraw_sheet_opened"
  | "withdraw_kept_goal"
  | "learn_card_expanded"
  | "reminder_action"
  | "install_prompt_action";

type EventMetadata = Record<string, string | number | boolean | null>;

/**
 * Fire-and-forget event tracking. Never throws or blocks UI/navigation.
 */
export function trackEvent(
  eventName: TrackableEventName,
  metadata: EventMetadata = {}
): void {
  try {
    if (typeof window === "undefined") return;
    void fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventName, metadata }),
      keepalive: true,
    }).catch(() => {
      // Non-blocking: swallow network errors
    });
  } catch {
    // Non-blocking
  }
}

const SESSION_THROTTLE_KEY = "digibag_last_session_event_ms";
const SESSION_THROTTLE_MS = 30 * 60 * 1000;

/**
 * Emits app_session_started at most once per 30 minutes per browser/device.
 */
export function trackSessionStartIfDue(): void {
  try {
    if (typeof window === "undefined") return;
    const now = Date.now();
    const raw = window.localStorage.getItem(SESSION_THROTTLE_KEY);
    const last = raw ? Number(raw) : 0;
    if (Number.isFinite(last) && now - last < SESSION_THROTTLE_MS) {
      return;
    }
    window.localStorage.setItem(SESSION_THROTTLE_KEY, String(now));
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    trackEvent("app_session_started", { is_standalone: isStandalone });
  } catch {
    // Non-blocking
  }
}
