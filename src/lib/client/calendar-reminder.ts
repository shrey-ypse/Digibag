"use client";

export const REMINDER_SET_KEY = "digibag_reminder_set";
export const REMINDER_DISMISSED_KEY = "digibag_reminder_dismissed";

export function isIosBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isAppleDevice = /iPad|iPhone|iPod/i.test(ua);
  const isTouchMac =
    navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return isAppleDevice || isTouchMac;
}

export function getNextNinePmIstDateYmd(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) =>
    Number.parseInt(parts.find((p) => p.type === type)?.value ?? "0", 10);

  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = get("hour");

  // If current IST time is already 9:00 PM or later, schedule starting tomorrow IST
  const dayOffset = hour >= 21 ? 1 : 0;
  const targetUtc = new Date(Date.UTC(year, month - 1, day + dayOffset));

  const y = String(targetUtc.getUTCFullYear());
  const m = String(targetUtc.getUTCMonth() + 1).padStart(2, "0");
  const d = String(targetUtc.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export function getVaultUrl(): string {
  if (typeof window === "undefined") return "https://digibag.app/vault";
  return `${window.location.origin}/vault`;
}

export function buildGoogleCalendarUrl(
  vaultUrl: string = getVaultUrl(),
  now: Date = new Date()
): string {
  const ymd = getNextNinePmIstDateYmd(now);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: "DigiBag · Log today's ₹50 drop",
    dates: `${ymd}T210000/${ymd}T210500`,
    ctz: "Asia/Kolkata",
    recur: "RRULE:FREQ=DAILY",
    details: `Keep ₹50 out of your UPI balance today: ${vaultUrl}`,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function formatUtcTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function buildIcsContent(
  vaultUrl: string = getVaultUrl(),
  now: Date = new Date()
): string {
  // 9:00 PM - 9:05 PM IST (UTC+05:30, no DST) == 15:30:00Z - 15:35:00Z on the same calendar date
  const ymd = getNextNinePmIstDateYmd(now);
  const dtStamp = formatUtcTimestamp(now);
  const uid = `digibag-daily-9pm-${ymd}@digibag.app`;
  const description = escapeIcsText(
    `Keep ₹50 out of your UPI balance today.\nOpen Vault: ${vaultUrl}`
  );

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DigiBag//Daily 9 PM Reminder//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${ymd}T153000Z`,
    `DTEND:${ymd}T153500Z`,
    "RRULE:FREQ=DAILY",
    `SUMMARY:${escapeIcsText("DigiBag · Log today's ₹50 drop")}`,
    `DESCRIPTION:${description}`,
    `URL:${vaultUrl}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:PT0S",
    `DESCRIPTION:${escapeIcsText("Log today's ₹50 drop in DigiBag")}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.join("\r\n")}\r\n`;
}

export function downloadReminderIcs(vaultUrl: string = getVaultUrl()): void {
  const ics = buildIcsContent(vaultUrl);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = "digibag-9pm-reminder.ics";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
