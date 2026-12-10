"use client";

import { useState, useTransition } from "react";
import { trackEvent } from "@/lib/client/events";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, ExternalLink, Loader2, X } from "lucide-react";
import { completeGoalCheckoutAction } from "@/app/actions/goals";
import { ProductThumbnail } from "@/components/goals/ProductThumbnail";
import {
  formatInr,
  formatInrFromPaise,
  isSafeHttpUrl,
  type GoalRecord,
} from "@/lib/domain/goals";

interface CheckoutPreviewProps {
  goal: GoalRecord;
  daysTaken: number;
}

function getStoreButtonLabel(domain: string): string {
  const clean = domain.trim().toLowerCase();
  if (!clean || clean === "manual entry" || clean === "store link") {
    return "Store";
  }
  const base = clean.split(".")[0] ?? clean;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

export function CheckoutPreview({ goal, daysTaken }: CheckoutPreviewProps) {
  const router = useRouter();
  const [withdrawModalOpen, setWithdrawModalOpen] = useState(false);
  const [completedBuy, setCompletedBuy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const savedInr = Math.round(goal.saved_paise / 100);
  const simulatedFeeInr = Math.min(Math.round(savedInr * 0.025), 199);
  const safeProductUrl = isSafeHttpUrl(goal.product_url)
    ? goal.product_url
    : null;
  const storeName = getStoreButtonLabel(goal.merchant_domain);

  function handleBuyProduct() {
    if (isPending || completedBuy) return;
    setErrorMessage(null);

    startTransition(async () => {
      const result = await completeGoalCheckoutAction({
        goalId: goal.id,
        intentType: "affiliate_checkout",
      });

      if (result.error) {
        setErrorMessage(result.error);
        return;
      }

      setCompletedBuy(true);
      if (safeProductUrl) {
        window.open(safeProductUrl, "_blank", "noopener,noreferrer");
      }
      router.refresh();
    });
  }

  function handleConfirmWithdraw() {
    if (isPending) return;
    setErrorMessage(null);

    startTransition(async () => {
      const result = await completeGoalCheckoutAction({
        goalId: goal.id,
        intentType: "cash_withdraw",
      });

      if (result.error) {
        setErrorMessage(result.error);
        return;
      }

      setWithdrawModalOpen(false);
      router.push("/vault");
      router.refresh();
    });
  }

  return (
    <main className="flex flex-1 flex-col justify-between px-5 pb-8 pt-[calc(1.25rem+env(safe-area-inset-top))] safe-bottom">
      <div className="space-y-6">
        {/* Top Close Chrome */}
        <header className="flex items-center justify-between">
          <Link
            href="/vault"
            aria-label="Close checkout preview"
            className="-ml-2 flex h-9 w-9 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#121215] hover:text-[#FAFAFA]"
          >
            <X className="h-5 w-5" />
          </Link>
          <span className="rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#10B981]">
            100% Funded
          </span>
        </header>

        {/* Editorial Celebration Header */}
        <section className="space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]">
            <Check className="h-6 w-6 stroke-[2.25]" />
          </div>
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight text-[#FAFAFA]">
              Goal Unlocked
            </h1>
            <p className="mt-1 text-[14px] leading-relaxed text-[#A1A1AA] tabular-nums">
              You saved {formatInrFromPaise(goal.saved_paise)} in {daysTaken}{" "}
              {daysTaken === 1 ? "day" : "days"} — zero debt, zero gold GST.
            </p>
          </div>
        </section>

        {/* Funded Product Summary Card */}
        <section className="flex items-center gap-3.5 rounded-2xl border border-white/[0.08] bg-[#121215] p-4">
          <ProductThumbnail
            imageUrl={goal.image_url}
            alt={goal.title}
            sizeClass="h-14 w-14"
          />
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[15px] font-medium leading-snug text-[#FAFAFA]">
              {goal.title}
            </p>
            <div className="mt-1 flex items-center gap-2 text-[12px]">
              <span className="truncate text-[#71717A]">
                {goal.merchant_domain}
              </span>
              <span className="text-[#71717A]">·</span>
              <span className="shrink-0 font-semibold tabular-nums text-[#10B981]">
                {formatInrFromPaise(goal.saved_paise)} Ready
              </span>
            </div>
          </div>
        </section>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-[13px] text-[#FAFAFA]"
          >
            {errorMessage}
          </div>
        )}

        {completedBuy ? (
          /* Post-Checkout Confirmation State (iOS/PWA safe direct <a> link) */
          <section className="space-y-4 rounded-2xl border border-[#10B981]/40 bg-[#121215] p-5">
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-[#10B981]">
                Bought · 0% Fee Recorded
              </p>
              <h2 className="text-[18px] font-semibold text-[#FAFAFA]">
                {safeProductUrl
                  ? `Ready to check out on ${storeName}`
                  : "Goal marked complete"}
              </h2>
              <p className="text-[13px] leading-relaxed text-[#A1A1AA]">
                {safeProductUrl
                  ? "Use the direct button below if your browser blocked the new tab."
                  : "This goal has been moved to your Completed Goals."}
              </p>
            </div>

            {safeProductUrl && (
              <a
                href={safeProductUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] text-[15px] font-semibold text-[#09090B] transition-transform duration-150 active:scale-[0.98]"
              >
                <span>Open on {storeName}</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            )}

            <Link
              href="/vault"
              className="flex h-11 w-full items-center justify-center rounded-xl border border-white/[0.08] bg-[#18181B] text-[14px] font-medium text-[#FAFAFA] transition-colors hover:bg-white/[0.08]"
            >
              Back to Vault
            </Link>
          </section>
        ) : (
          /* Decision Cards */
          <section className="space-y-4">
            {/* Decision Card 1: Buy Product — 0% Fee */}
            <div className="rounded-2xl border border-[#10B981]/40 bg-[#121215] p-5">
              <h2 className="text-[16px] font-semibold text-[#FAFAFA]">
                Buy Product — 0% Fee
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#A1A1AA] tabular-nums">
                Open your product link via our 0%-fee checkout rail.{" "}
                {formatInrFromPaise(goal.saved_paise)} saved ={" "}
                {formatInrFromPaise(goal.saved_paise)} spent.
              </p>
              <button
                type="button"
                onClick={handleBuyProduct}
                disabled={isPending}
                className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] text-[15px] font-semibold text-[#09090B] transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <span>
                      {safeProductUrl
                        ? `Open on ${storeName}`
                        : "Confirm 0%-Fee Checkout"}
                    </span>
                    <ArrowRight className="h-4 w-4 stroke-[2.25]" />
                  </>
                )}
              </button>
            </div>

            {/* Decision Card 2: Withdraw Cash Instead */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-5">
              <h2 className="text-[15px] font-medium text-[#A1A1AA]">
                Withdraw Cash Instead
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717A] tabular-nums">
                In our live wallet, breaking a goal for raw cash carries a 2.5%
                discipline fee ({formatInr(simulatedFeeInr)} here, capped at
                ₹199) to stop impulse withdrawals.
              </p>
              <button
                type="button"
                onClick={() => {
                  trackEvent("withdraw_sheet_opened", { goal_id: goal.id });
                  setWithdrawModalOpen(true);
                }}
                disabled={isPending}
                className="mt-4 flex h-11 w-full items-center justify-center rounded-xl border border-white/[0.08] bg-[#18181B] text-[14px] font-medium text-[#A1A1AA] transition-colors hover:text-[#FAFAFA] active:scale-[0.98] disabled:opacity-60"
              >
                Withdraw Cash
              </button>
            </div>
          </section>
        )}
      </div>

      {/* 2-Step Withdraw Confirmation Bottom Sheet */}
      {withdrawModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm cash withdrawal"
          onClick={() => {
            if (!isPending) setWithdrawModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-[430px] rounded-t-2xl border-t border-x border-white/[0.08] bg-[#121215] px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
            <h3 className="text-[18px] font-semibold text-[#FAFAFA]">
              Skip this item and take cash?
            </h3>
            <p className="mt-1.5 text-[14px] leading-relaxed text-[#A1A1AA] tabular-nums">
              You already did the hard part by saving{" "}
              {formatInrFromPaise(goal.saved_paise)}. Sure you want to break
              this goal?
            </p>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  trackEvent("withdraw_kept_goal", { goal_id: goal.id });
                  setWithdrawModalOpen(false);
                }}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-[#FAFAFA] text-[15px] font-semibold text-[#09090B] transition-transform duration-150 active:scale-[0.98] disabled:opacity-60"
              >
                Keep Goal
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmWithdraw}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#EF4444]/30 bg-transparent text-[14px] font-medium text-[#EF4444] transition-colors hover:bg-[#EF4444]/10 active:scale-[0.98] disabled:opacity-60"
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Confirm Cash Withdraw</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
