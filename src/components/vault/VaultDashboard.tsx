"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  ChevronDown,
  Flame,
  MoreHorizontal,
  Plus,
  X,
} from "lucide-react";
import {
  deleteGoalAction,
  logDepositAction,
  undoDepositAction,
} from "@/app/actions/goals";
import { ProductThumbnail } from "@/components/goals/ProductThumbnail";

const InstallPrompt = dynamic(
  () =>
    import("@/components/pwa/InstallPrompt").then((m) => m.InstallPrompt),
  { ssr: false }
);
const CustomDepositSheet = dynamic(
  () =>
    import("@/components/vault/CustomDepositSheet").then(
      (m) => m.CustomDepositSheet
    ),
  { ssr: false }
);
import {
  buildGoogleCalendarUrl,
  downloadReminderIcs,
  isIosBrowser,
  REMINDER_DISMISSED_KEY,
  REMINDER_SET_KEY,
} from "@/lib/client/calendar-reminder";
import { trackEvent, trackSessionStartIfDue } from "@/lib/client/events";
import {
  computeDynamicDailyPace,
  estimateMicroLoanCostInr,
  formatInr,
  formatInrFromPaise,
  type GoalRecord,
} from "@/lib/domain/goals";
import { getParkingSpotInfo, type ParkingSpot } from "@/lib/domain/onboarding";

interface VaultDashboardProps {
  initialGoals: GoalRecord[];
  initialStreakDays: number;
  parkingSpot: ParkingSpot | null;
  todayIstDate: string;
  initialTodaySavedByGoal: Record<string, number>;
}

interface ToastState {
  message: string;
  undoDepositId?: string;
  undoGoalId?: string;
  undoAmountPaise?: number;
}

const QUICK_DROP_AMOUNTS = [20, 50, 100] as const;

export function VaultDashboard({
  initialGoals,
  initialStreakDays,
  parkingSpot,
  todayIstDate,
  initialTodaySavedByGoal,
}: VaultDashboardProps) {
  const [goals, setGoals] = useState<GoalRecord[]>(initialGoals);
  const [streakDays, setStreakDays] = useState(initialStreakDays);
  const [todaySavedByGoal, setTodaySavedByGoal] = useState<
    Record<string, number>
  >(initialTodaySavedByGoal);
  const [pendingGoalId, setPendingGoalId] = useState<string | null>(null);
  const [customSheetGoal, setCustomSheetGoal] = useState<GoalRecord | null>(
    null
  );
  const [deleteConfirmGoal, setDeleteConfirmGoal] =
    useState<GoalRecord | null>(null);
  const [deletingGoalId, setDeletingGoalId] = useState<string | null>(null);
  const [completedOpen, setCompletedOpen] = useState(false);
  const [toastState, setToastState] = useState<ToastState | null>(null);
  const [undoingDeposit, setUndoingDeposit] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [installVisible, setInstallVisible] = useState(false);
  const [showReminderNudge, setShowReminderNudge] = useState(false);
  const [isIos, setIsIos] = useState(false);

  // Synchronous lock prevents rapid double-taps before React state flushes
  const inFlightGoalsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    trackSessionStartIfDue();
    trackEvent("tab_viewed", { tab: "vault" });
    setIsIos(isIosBrowser());
    try {
      const alreadySet = localStorage.getItem(REMINDER_SET_KEY) === "1";
      const dismissed = localStorage.getItem(REMINDER_DISMISSED_KEY) === "1";
      if (!alreadySet && !dismissed) {
        setShowReminderNudge(true);
      }
    } catch {
      // Ignore storage errors
    }

    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const parkingInfo = getParkingSpotInfo(parkingSpot);

  const activeAndUnlockedGoals = goals.filter(
    (g) => g.status === "active" || g.status === "unlocked"
  );
  const pastGoals = goals.filter(
    (g) => g.status === "bought_0_fee" || g.status === "withdrawn_cash"
  );

  const totalSavedPaise = activeAndUnlockedGoals.reduce(
    (sum, g) => sum + g.saved_paise,
    0
  );

  function showToast(
    message: string,
    undo?: { depositId: string; goalId: string; amountPaise: number }
  ) {
    setToastState({
      message,
      undoDepositId: undo?.depositId,
      undoGoalId: undo?.goalId,
      undoAmountPaise: undo?.amountPaise,
    });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastState(null);
    }, undo ? 10000 : 3500);
  }

  async function handleUndoDeposit() {
    if (!toastState?.undoDepositId || undoingDeposit) return;
    const depositId = toastState.undoDepositId;
    const goalId = toastState.undoGoalId;
    const amountPaise = toastState.undoAmountPaise ?? 0;

    setUndoingDeposit(true);
    setErrorBanner(null);
    try {
      const result = await undoDepositAction(depositId);
      if (result.error || !result.goal) {
        setErrorBanner(result.error ?? "Could not undo this deposit.");
        return;
      }
      const updatedGoal = result.goal;
      setGoals((prev) =>
        prev.map((item) => (item.id === updatedGoal.id ? updatedGoal : item))
      );
      if (typeof result.streakDays === "number") {
        setStreakDays(result.streakDays);
      }
      if (goalId && amountPaise > 0) {
        setTodaySavedByGoal((prev) => ({
          ...prev,
          [goalId]: Math.max(0, (prev[goalId] ?? 0) - amountPaise),
        }));
      }
      showToast("Deposit undone.");
    } catch {
      setErrorBanner("Network hiccup while undoing. Check your connection.");
    } finally {
      setUndoingDeposit(false);
    }
  }

  async function handleConfirmDeleteGoal() {
    if (!deleteConfirmGoal || deletingGoalId) return;
    const targetId = deleteConfirmGoal.id;
    setDeletingGoalId(targetId);
    setErrorBanner(null);
    try {
      const result = await deleteGoalAction(targetId);
      if (result.error) {
        setErrorBanner(result.error);
        return;
      }
      setGoals((prev) => prev.filter((g) => g.id !== targetId));
      setDeleteConfirmGoal(null);
      showToast("Goal deleted.");
    } catch {
      setErrorBanner("Network hiccup while deleting. Check your connection.");
    } finally {
      setDeletingGoalId(null);
    }
  }

  async function handleLogDeposit(goalId: string, amountInr: number) {
    if (inFlightGoalsRef.current.has(goalId)) {
      return;
    }

    inFlightGoalsRef.current.add(goalId);
    setPendingGoalId(goalId);
    setErrorBanner(null);

    const idempotencyKey = crypto.randomUUID();

    try {
      const result = await logDepositAction({
        goalId,
        amountInr,
        idempotencyKey,
      });

      if (result.error || !result.goal) {
        setErrorBanner(
          result.error ?? "Could not log this deposit. Please try again."
        );
        return;
      }

      const updatedGoal = result.goal;
      setGoals((prev) =>
        prev.map((item) => (item.id === updatedGoal.id ? updatedGoal : item))
      );

      if (typeof result.streakDays === "number") {
        setStreakDays(result.streakDays);
      }

      if (result.depositCreated) {
        setTodaySavedByGoal((prev) => ({
          ...prev,
          [updatedGoal.id]: (prev[updatedGoal.id] ?? 0) + amountInr * 100,
        }));
      }

      setCustomSheetGoal(null);

      const spotLabel = getParkingSpotInfo(
        result.parkingSpot ?? parkingSpot
      ).shortLabel;
      showToast(
        `Logged ${formatInr(amountInr)} · Move ${formatInr(amountInr)} to your ${spotLabel}.`,
        result.depositId
          ? {
              depositId: result.depositId,
              goalId: updatedGoal.id,
              amountPaise: amountInr * 100,
            }
          : undefined
      );
    } catch {
      setErrorBanner("Network hiccup while saving. Check your connection.");
    } finally {
      inFlightGoalsRef.current.delete(goalId);
      setPendingGoalId(null);
    }
  }

  return (
    <main className="flex flex-1 flex-col px-5 pb-28 pt-[calc(1.75rem+env(safe-area-inset-top))]">
      {/* Top Summary Strip */}
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
            Total Saved
          </p>
          <p className="mt-1 text-[36px] font-semibold leading-none tracking-tight tabular-nums text-[#FAFAFA]">
            {formatInrFromPaise(totalSavedPaise)}
          </p>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#121215] px-2.5 py-1 text-[12px] font-medium tabular-nums text-[#FAFAFA]">
            <Flame className="h-3.5 w-3.5 text-[#10B981]" />
            <span>{streakDays}d streak</span>
          </span>
          <span className="rounded-full border border-white/[0.08] bg-[#121215] px-2.5 py-1 text-[12px] font-medium text-[#A1A1AA]">
            {parkingInfo.shortLabel}
          </span>
        </div>
      </header>

      {errorBanner && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-[13px] text-[#FAFAFA]"
        >
          {errorBanner}
        </div>
      )}

      {/* Active & Unlocked Goal Cards */}
      <section className="mt-6 space-y-4">
        {activeAndUnlockedGoals.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-6 text-center">
            <p className="text-[15px] leading-relaxed text-[#A1A1AA]">
              No active desires right now. Lock your next goal before pocket
              money disappears on UPI.
            </p>
            <Link
              href="/add"
              className="mt-5 inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#10B981] px-5 text-[14px] font-semibold text-[#09090B] transition-transform duration-150 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4 stroke-[2.25]" />
              <span>Add First Goal</span>
            </Link>
          </div>
        ) : (
          activeAndUnlockedGoals.map((goal) => {
            const isUnlocked =
              goal.status === "unlocked" ||
              goal.saved_paise >= goal.target_paise;
            const rawPct =
              goal.target_paise > 0
                ? Math.round((goal.saved_paise / goal.target_paise) * 100)
                : 0;
            const pctClamped = Math.min(100, Math.max(0, rawPct));
            const isBusy = pendingGoalId === goal.id;

            const savedInr = Math.round(goal.saved_paise / 100);
            const targetInr = Math.round(goal.target_paise / 100);
            const fullLoanAvoided = estimateMicroLoanCostInr(targetInr);
            const proportionalAvoided =
              targetInr > 0
                ? Math.round(
                    (Math.min(savedInr, targetInr) / targetInr) * fullLoanAvoided
                  )
                : 0;

            return (
              <article
                key={goal.id}
                className={`rounded-2xl border bg-[#121215] p-5 transition-colors duration-200 ${
                  isUnlocked
                    ? "border-[#10B981]/40"
                    : "border-white/[0.08]"
                }`}
              >
                {/* Card Header Row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <ProductThumbnail
                      imageUrl={goal.image_url}
                      alt={goal.title}
                      sizeClass="h-12 w-12"
                    />
                    <div className="min-w-0">
                      <h2 className="line-clamp-2 text-[16px] font-medium leading-snug text-[#FAFAFA]">
                        {goal.title}
                      </h2>
                      <p className="mt-0.5 truncate text-[12px] text-[#71717A]">
                        {goal.merchant_domain}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isUnlocked ? (
                      <span className="shrink-0 rounded-full bg-[#10B981]/15 px-2.5 py-1 text-[11px] font-semibold text-[#10B981]">
                        100% Funded
                      </span>
                    ) : (
                      <span className="shrink-0 text-[14px] font-semibold tabular-nums text-[#FAFAFA]">
                        {pctClamped}%
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmGoal(goal)}
                      aria-label="Goal options"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#71717A] transition-colors hover:bg-[#1C1C21] hover:text-[#FAFAFA] focus:outline-none"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Section */}
                {(() => {
                  const pace = computeDynamicDailyPace(
                    goal,
                    todayIstDate,
                    todaySavedByGoal[goal.id] ?? 0
                  );
                  return (
                    <div className="mt-4 space-y-2">
                      <div className="flex items-baseline justify-between gap-2 text-[13px] tabular-nums">
                        <span>
                          <span className="font-semibold text-[#FAFAFA]">
                            {formatInrFromPaise(goal.saved_paise)}
                          </span>{" "}
                          <span className="text-[#71717A]">
                            of {formatInrFromPaise(goal.target_paise)}
                          </span>
                        </span>
                        {!isUnlocked && (
                          <span className="text-[12px] text-[#71717A]">
                            {formatInrFromPaise(pace.dailyPacePaise)}/day ·{" "}
                            {pace.remainingDays}d left
                          </span>
                        )}
                      </div>

                      <div className="h-[6px] w-full overflow-hidden rounded-full bg-[#27272A]">
                        <div
                          className="h-full rounded-full bg-[#10B981] transition-all duration-300 ease-out"
                          style={{ width: `${pctClamped}%` }}
                        />
                      </div>

                      {!isUnlocked && pace.todayTargetHit && (
                        <div className="pt-0.5">
                          <span className="inline-flex items-center rounded-full bg-[#10B981]/12 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#10B981]">
                            Today&apos;s {formatInrFromPaise(pace.todayTargetPaise)}{" "}
                            logged ✓
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Quick-Drop Row or Unlocked CTA */}
                {isUnlocked ? (
                  <Link
                    href={`/vault/checkout/${goal.id}`}
                    className="mt-4 flex h-[46px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#10B981] text-[15px] font-semibold text-[#09090B] transition-transform duration-150 active:scale-[0.98]"
                  >
                    <span>Unlock Checkout</span>
                    <ArrowRight className="h-4 w-4 stroke-[2.25]" />
                  </Link>
                ) : (
                  <div
                    className={`mt-4 grid grid-cols-4 gap-2 transition-opacity ${
                      isBusy ? "opacity-60" : "opacity-100"
                    }`}
                  >
                    {QUICK_DROP_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleLogDeposit(goal.id, amt)}
                        className="h-11 rounded-[10px] border border-white/[0.08] bg-[#18181B] text-[13px] font-medium tabular-nums text-[#FAFAFA] transition-transform duration-150 hover:bg-white/[0.08] active:scale-[0.98] disabled:cursor-not-allowed"
                      >
                        +₹{amt}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setCustomSheetGoal(goal)}
                      className="h-11 rounded-[10px] border border-white/[0.08] bg-[#18181B] text-[13px] font-medium text-[#A1A1AA] transition-transform duration-150 hover:bg-white/[0.08] hover:text-[#FAFAFA] active:scale-[0.98] disabled:cursor-not-allowed"
                    >
                      Custom
                    </button>
                  </div>
                )}

                {/* Anti-Debt Footer Line */}
                <p className="mt-4 border-t border-white/[0.08] pt-3 text-[12px] tabular-nums text-[#71717A]">
                  {formatInrFromPaise(goal.saved_paise)} kept safe from UPI
                  impulse · ~{formatInr(proportionalAvoided)} loan cost avoided
                </p>
              </article>
            );
          })
        )}
      </section>

      {/* Collapsible Completed / Past Goals */}
      {pastGoals.length > 0 && (
        <section className="mt-6">
          <button
            type="button"
            onClick={() => setCompletedOpen((prev) => !prev)}
            className="flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-[#121215] px-4 py-3 text-[13px] font-medium text-[#A1A1AA]"
          >
            <span className="tabular-nums">
              Completed Goals ({pastGoals.length})
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${
                completedOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {completedOpen && (
            <div className="mt-2.5 space-y-2.5">
              {pastGoals.map((goal) => (
                <div
                  key={goal.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#121215] p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <ProductThumbnail
                      imageUrl={goal.image_url}
                      alt={goal.title}
                      sizeClass="h-10 w-10"
                      muted
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium text-[#A1A1AA]">
                        {goal.title}
                      </p>
                      <p className="text-[12px] tabular-nums text-[#71717A]">
                        {formatInrFromPaise(goal.target_paise)}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-white/[0.08] bg-[#18181B] px-2.5 py-1 text-[11px] font-medium text-[#A1A1AA]">
                    {goal.status === "bought_0_fee"
                      ? "Bought · 0% Fee"
                      : "Withdrawn"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Subtle Non-Cluttering Helper Strip (at most one strip shown below goals) */}
      <div className="mt-5 space-y-2.5">
        <InstallPrompt
          variant="vault"
          onVaultVisibilityChange={setInstallVisible}
        />

        {!installVisible && showReminderNudge && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#121215] px-3.5 py-2.5">
            {isIos ? (
              <button
                type="button"
                onClick={() => {
                  downloadReminderIcs();
                  setShowReminderNudge(false);
                  try {
                    localStorage.setItem(REMINDER_SET_KEY, "1");
                  } catch {
                    // Ignore storage errors
                  }
                  showToast("Downloaded 9 PM reminder (.ics)");
                }}
                className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <Bell className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                <span className="truncate">Set 9 PM reminder</span>
              </button>
            ) : (
              <a
                href={buildGoogleCalendarUrl()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setShowReminderNudge(false);
                  try {
                    localStorage.setItem(REMINDER_SET_KEY, "1");
                  } catch {
                    // Ignore storage errors
                  }
                }}
                className="flex min-w-0 flex-1 items-center gap-2 text-[13px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
              >
                <Bell className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                <span className="truncate">Set 9 PM reminder</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setShowReminderNudge(false);
                try {
                  localStorage.setItem(REMINDER_DISMISSED_KEY, "1");
                } catch {
                  // Ignore storage errors
                }
              }}
              aria-label="Dismiss 9 PM reminder"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#71717A] hover:text-[#FAFAFA]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Custom Deposit Bottom Sheet */}
      <CustomDepositSheet
        open={Boolean(customSheetGoal)}
        goalTitle={customSheetGoal?.title ?? ""}
        submitting={
          Boolean(customSheetGoal) && pendingGoalId === customSheetGoal?.id
        }
        onClose={() => setCustomSheetGoal(null)}
        onSubmitAmount={(amount) => {
          if (customSheetGoal) {
            void handleLogDeposit(customSheetGoal.id, amount);
          }
        }}
      />

      {/* Delete Goal Confirmation Bottom Sheet */}
      {deleteConfirmGoal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 px-4 pb-6"
          onClick={() => !deletingGoalId && setDeleteConfirmGoal(null)}
        >
          <div
            className="w-full max-w-[390px] rounded-2xl border border-[#27272A] bg-[#121215] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-[16px] font-semibold text-[#FAFAFA]">
              Delete this goal?
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#A1A1AA]">
              &ldquo;{deleteConfirmGoal.title}&rdquo; will be removed from your
              Vault.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                disabled={Boolean(deletingGoalId)}
                onClick={() => setDeleteConfirmGoal(null)}
                className="flex-1 rounded-xl border border-[#27272A] bg-[#18181B] py-3 text-[14px] font-medium text-[#FAFAFA] transition-colors hover:bg-[#27272A] focus:outline-none disabled:opacity-50"
              >
                Keep Goal
              </button>
              <button
                type="button"
                disabled={Boolean(deletingGoalId)}
                onClick={() => void handleConfirmDeleteGoal()}
                className="flex-1 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/15 py-3 text-[14px] font-semibold text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/25 focus:outline-none disabled:opacity-50"
              >
                {deletingGoalId ? "Deleting..." : "Delete Goal"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Parking Reminder Toast */}
      {toastState && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100%-2.5rem)] max-w-[390px] -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[#10B981]/30 bg-[#121215] px-4 py-3 text-[13px] font-medium text-[#FAFAFA]"
        >
          <span className="min-w-0 flex-1">{toastState.message}</span>
          {toastState.undoDepositId && (
            <button
              type="button"
              disabled={undoingDeposit}
              onClick={() => void handleUndoDeposit()}
              className="shrink-0 rounded-lg border border-[#27272A] bg-[#18181B] px-2.5 py-1 text-[12px] font-semibold text-[#10B981] transition-colors hover:bg-[#27272A] focus:outline-none disabled:opacity-50"
            >
              {undoingDeposit ? "Undoing..." : "Undo"}
            </button>
          )}
        </div>
      )}
    </main>
  );
}
