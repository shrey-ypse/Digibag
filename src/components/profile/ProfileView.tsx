"use client";

import { useEffect, useRef, useState } from "react";
import { trackEvent } from "@/lib/client/events";
import { Check, LogOut } from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { updateParkingSpotAction } from "@/app/actions/profile";
import { DailyReminderCard } from "@/components/profile/DailyReminderCard";
import { InstallPrompt } from "@/components/pwa/InstallPrompt";
import {
  getMoneyLeakLabel,
  getParkingSpotInfo,
  PARKING_SPOTS,
  type IncomeRhythm,
  type MoneyLeak,
  type ParkingSpot,
} from "@/lib/domain/onboarding";

interface ProfileViewProps {
  email: string;
  incomeRhythm: IncomeRhythm | null;
  moneyLeak: MoneyLeak | null;
  initialParkingSpot: ParkingSpot | null;
  stats: {
    goalsCreated: number;
    goalsUnlocked: number;
    depositsLogged: number;
    longestStreak: number;
  };
}

function getPersonaTag(incomeRhythm: IncomeRhythm | null): string {
  switch (incomeRhythm) {
    case "fixed_allowance":
      return "Fixed Allowance";
    case "irregular_gigs":
      return "Irregular Gigs";
    case "mixed_upi_drain":
      return "Mixed · UPI Fast";
    default:
      return "Beta Member";
  }
}

export function ProfileView({
  email,
  incomeRhythm,
  moneyLeak,
  initialParkingSpot,
  stats,
}: ProfileViewProps) {
  const moneyLeakLabel = getMoneyLeakLabel(moneyLeak);
  const [parkingSpot, setParkingSpot] = useState<ParkingSpot | null>(
    initialParkingSpot
  );
  const [savingSpot, setSavingSpot] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    trackEvent("tab_viewed", { tab: "profile" });
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function showToast(msg: string) {
    setToastMessage(msg);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setToastMessage(null), 3000);
  }

  async function handleSelectSpot(nextSpot: ParkingSpot) {
    if (nextSpot === parkingSpot || savingSpot) return;
    const prevSpot = parkingSpot;
    setParkingSpot(nextSpot);
    setSavingSpot(true);
    setErrorMessage(null);

    const result = await updateParkingSpotAction({ parkingSpot: nextSpot });
    setSavingSpot(false);

    if (result.error) {
      setParkingSpot(prevSpot);
      setErrorMessage(result.error);
      return;
    }

    const label = getParkingSpotInfo(nextSpot).shortLabel;
    showToast(`Parking spot saved: ${label}`);
  }

  return (
    <main className="flex flex-1 flex-col justify-between px-5 pb-28 pt-[calc(1.75rem+env(safe-area-inset-top))]">
      <div className="space-y-6">
        {/* Header */}
        <header>
          <h1 className="text-[24px] font-semibold tracking-tight text-[#FAFAFA]">
            Profile
          </h1>
          <p className="mt-1 truncate text-[14px] text-[#A1A1AA]">{email}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-full border border-white/[0.08] bg-[#121215] px-2.5 py-1 text-[12px] font-medium text-[#A1A1AA]">
              {getPersonaTag(incomeRhythm)}
            </span>
            {moneyLeakLabel && (
              <span className="rounded-full border border-white/[0.08] bg-[#121215] px-2.5 py-1 text-[12px] font-medium text-[#A1A1AA]">
                {moneyLeakLabel}
              </span>
            )}
            <span className="rounded-full border border-white/[0.08] bg-[#121215] px-2.5 py-1 text-[12px] font-medium text-[#71717A]">
              Closed Beta
            </span>
          </div>
        </header>

        {/* 2x2 Minimal Hairline Beta Stats Card */}
        <section
          aria-label="Personal beta statistics"
          className="grid grid-cols-2 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121215]"
        >
          <div className="border-b border-r border-white/[0.08] p-4">
            <p className="text-[22px] font-semibold tabular-nums text-[#FAFAFA]">
              {stats.goalsCreated}
            </p>
            <p className="mt-1 text-[12px] font-medium text-[#71717A]">
              Goals Created
            </p>
          </div>
          <div className="border-b border-white/[0.08] p-4">
            <p className="text-[22px] font-semibold tabular-nums text-[#FAFAFA]">
              {stats.goalsUnlocked}
            </p>
            <p className="mt-1 text-[12px] font-medium text-[#71717A]">
              Goals Unlocked
            </p>
          </div>
          <div className="border-r border-white/[0.08] p-4">
            <p className="text-[22px] font-semibold tabular-nums text-[#FAFAFA]">
              {stats.depositsLogged}
            </p>
            <p className="mt-1 text-[12px] font-medium text-[#71717A]">
              Deposits Logged
            </p>
          </div>
          <div className="p-4">
            <p className="text-[22px] font-semibold tabular-nums text-[#FAFAFA]">
              {stats.longestStreak}d
            </p>
            <p className="mt-1 text-[12px] font-medium text-[#71717A]">
              Longest Streak
            </p>
          </div>
        </section>

        {/* Editable Real-Cash Parking Spot */}
        <section className="space-y-2.5">
          <p className="text-[12px] font-medium uppercase tracking-wider text-[#71717A]">
            Cash Parking Spot
          </p>
          <div
            className="space-y-2.5"
            role="radiogroup"
            aria-label="Cash parking spot"
          >
            {PARKING_SPOTS.map((spot) => {
              const selected = parkingSpot === spot.value;
              return (
                <button
                  key={spot.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={savingSpot}
                  onClick={() => handleSelectSpot(spot.value)}
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-all duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]/60 active:scale-[0.98] ${
                    selected
                      ? "border-[#10B981]/50 bg-[#10B981]/[0.08]"
                      : "border-white/[0.08] bg-[#121215] hover:bg-[#18181B]"
                  }`}
                >
                  <div className="pr-3">
                    <div className="text-[14px] font-medium text-[#FAFAFA]">
                      {spot.label}
                    </div>
                    <div className="mt-0.5 text-[12px] text-[#A1A1AA]">
                      {spot.subtitle}
                    </div>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      selected
                        ? "border-[#10B981] bg-[#10B981] text-[#09090B]"
                        : "border-white/20 bg-transparent"
                    }`}
                  >
                    {selected && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                </button>
              );
            })}
          </div>

          {errorMessage && (
            <p className="text-[13px] text-[#EF4444]">{errorMessage}</p>
          )}
        </section>

        {/* Daily 9 PM IST Calendar Reminder */}
        <DailyReminderCard
          onReminderTriggered={() =>
            showToast("9 PM reminder ready — confirm in your calendar")
          }
        />

        {/* Install App Helper */}
        <InstallPrompt variant="profile" />
      </div>

      {/* Footer Section */}
      <footer className="space-y-3 pt-8">
        <div className="rounded-xl border border-white/[0.08] bg-[#121215] px-4 py-3 text-[12px] leading-relaxed text-[#71717A]">
          Version 1 is 100% non-custodial and stores zero banking or UPI
          credentials.
        </div>

        <form action={signOutAction}>
          <button
            type="submit"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-[#121215] text-[14px] font-medium text-[#A1A1AA] transition-all duration-150 hover:bg-[#18181B] hover:text-[#FAFAFA] active:scale-[0.98]"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </form>
      </footer>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] left-1/2 z-40 w-[calc(100%-2.5rem)] max-w-[390px] -translate-x-1/2 rounded-xl border border-[#10B981]/30 bg-[#121215] px-4 py-3 text-[13px] font-medium text-[#FAFAFA]"
        >
          {toastMessage}
        </div>
      )}
    </main>
  );
}
