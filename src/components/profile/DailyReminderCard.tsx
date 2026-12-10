"use client";

import { useEffect, useState } from "react";
import { Bell, Calendar } from "lucide-react";
import {
  buildGoogleCalendarUrl,
  downloadReminderIcs,
  isIosBrowser,
  REMINDER_SET_KEY,
} from "@/lib/client/calendar-reminder";

interface DailyReminderCardProps {
  onReminderTriggered?: () => void;
}

export function DailyReminderCard({
  onReminderTriggered,
}: DailyReminderCardProps) {
  const [ios, setIos] = useState(false);
  const [googleUrl, setGoogleUrl] = useState(
    "https://calendar.google.com/calendar/render"
  );

  useEffect(() => {
    setIos(isIosBrowser());
    setGoogleUrl(buildGoogleCalendarUrl());
  }, []);

  function markReminderSet() {
    try {
      localStorage.setItem(REMINDER_SET_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    onReminderTriggered?.();
  }

  function handleIcsDownload() {
    downloadReminderIcs();
    markReminderSet();
  }

  return (
    <section className="space-y-2.5">
      <p className="text-[12px] font-medium uppercase tracking-wider text-[#71717A]">
        Daily 9 PM Reminder
      </p>

      <div className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#121215] p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#18181B] text-[#10B981]">
            <Bell className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-[#FAFAFA]">
              9:00 PM IST Daily Drop Ping
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-[#A1A1AA]">
              Add a quiet daily calendar alert so your saving streak stays
              alive.
            </p>
          </div>
        </div>

        {ios ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleIcsDownload}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-[#18181B] text-[13px] font-medium text-[#FAFAFA] transition-transform duration-150 hover:bg-white/[0.08] active:scale-[0.98]"
            >
              <Calendar className="h-3.5 w-3.5 text-[#10B981]" />
              <span>Add to Apple Calendar (.ics)</span>
            </button>
            <a
              href={googleUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={markReminderSet}
              className="block text-center text-[12px] text-[#71717A] underline decoration-white/20 underline-offset-4 hover:text-[#A1A1AA]"
            >
              Use Google Calendar instead
            </a>
          </div>
        ) : (
          <div className="space-y-2">
            <a
              href={googleUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={markReminderSet}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-[#18181B] text-[13px] font-medium text-[#FAFAFA] transition-transform duration-150 hover:bg-white/[0.08] active:scale-[0.98]"
            >
              <Calendar className="h-3.5 w-3.5 text-[#10B981]" />
              <span>Add to Google Calendar</span>
            </a>
            <button
              type="button"
              onClick={handleIcsDownload}
              className="block w-full text-center text-[12px] text-[#71717A] underline decoration-white/20 underline-offset-4 hover:text-[#A1A1AA]"
            >
              Download .ics for Apple / Outlook
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
