"use client";

import { useEffect, useState, useTransition } from "react";
import { trackEvent } from "@/lib/client/events";
import { Loader2 } from "lucide-react";
import { createGoalAction } from "@/app/actions/goals";
import { ProductThumbnail } from "@/components/goals/ProductThumbnail";
import {
  calculateAntiDebtPreview,
  extractUrlAndShareTitle,
  formatInr,
} from "@/lib/domain/goals";
import {
  getMoneyLeakActionHint,
  getParkingSpotInfo,
  type MoneyLeak,
  type ParkingSpot,
} from "@/lib/domain/onboarding";
import type { FetchedProductMetadata } from "@/lib/security/safe-fetch";

interface GoalBuilderProps {
  mode: "onboarding" | "add";
  moneyLeak?: MoneyLeak | null;
  parkingSpot?: ParkingSpot | null;
}

const QUICK_TIMELINES = [7, 14, 30] as const;

const STARTER_DESIRES = [
  {
    chipLabel: "₹599 Serum",
    title: "Minimalist 10% Niacinamide Serum",
    priceInr: 599,
    days: 14 as const,
  },
  {
    chipLabel: "₹1,299 Earbuds",
    title: "Wireless Bluetooth Earbuds",
    priceInr: 1299,
    days: 14 as const,
  },
  {
    chipLabel: "₹1,799 Sneakers",
    title: "Everyday White Sneakers",
    priceInr: 1799,
    days: 30 as const,
  },
  {
    chipLabel: "₹899 Grooming",
    title: "Daily Grooming & Beard Kit",
    priceInr: 899,
    days: 14 as const,
  },
] as const;

export function GoalBuilder({
  mode,
  moneyLeak = null,
  parkingSpot = null,
}: GoalBuilderProps) {
  const [linkInput, setLinkInput] = useState("");
  const [fetching, setFetching] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState(false);

  const [productUrl, setProductUrl] = useState<string | null>(null);
  const [merchantDomain, setMerchantDomain] = useState("Manual Entry");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [priceText, setPriceText] = useState("");
  const [timelinePreset, setTimelinePreset] = useState<7 | 14 | 30 | "custom">(14);
  const [customDaysText, setCustomDaysText] = useState("21");

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const parsedPrice = Number.parseInt(priceText.replace(/[^\d]/g, ""), 10);
  const targetInr = Number.isFinite(parsedPrice) ? parsedPrice : 0;

  const parsedCustomDays = Number.parseInt(
    customDaysText.replace(/[^\d]/g, ""),
    10
  );
  const targetDays =
    timelinePreset === "custom"
      ? Number.isFinite(parsedCustomDays)
        ? parsedCustomDays
        : 0
      : timelinePreset;

  const canLockGoal =
    cardOpen &&
    title.trim().length >= 1 &&
    targetInr >= 100 &&
    targetInr <= 500000 &&
    targetDays >= 1 &&
    targetDays <= 365;

  const { dailyPaceInr, avoidedCostInr } = calculateAntiDebtPreview(
    targetInr,
    Math.max(1, targetDays)
  );

  const leakHint = getMoneyLeakActionHint(moneyLeak);
  const parkingLabel = getParkingSpotInfo(parkingSpot).shortLabel;

  async function handleFetchLink(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    const { url: extractedUrl, extractedTitle } =
      extractUrlAndShareTitle(linkInput);

    if (!extractedUrl) {
      setErrorMessage(
        "Could not spot a valid link. Paste a store link or pick a starter below."
      );
      return;
    }

    setFetching(true);

    try {
      const res = await fetch("/api/fetch-product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: extractedUrl }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        if (res.status === 429) {
          setErrorMessage(
            errBody?.error ?? "Too many link checks. Enter details manually below."
          );
          setFetching(false);
          return;
        }
        setProductUrl(extractedUrl);
        setMerchantDomain("Store Link");
        setImageUrl(null);
        if (extractedTitle && !title.trim()) {
          setTitle(extractedTitle);
        }
        setPriceText("");
        setFallbackNotice(true);
        setCardOpen(true);
        setFetching(false);
        return;
      }

      const data = (await res.json()) as FetchedProductMetadata;
      const { url: cleanResolvedUrl } = extractUrlAndShareTitle(data.productUrl);
      setProductUrl(cleanResolvedUrl ?? extractedUrl);
      setMerchantDomain(data.merchantDomain || "Store Link");
      setImageUrl(data.imageUrl);

      if (data.title) {
        setTitle(data.title);
      } else if (extractedTitle && !title.trim()) {
        setTitle(extractedTitle);
      }

      if (data.priceInr) {
        setPriceText(String(data.priceInr));
      } else {
        setPriceText("");
      }

      setFallbackNotice(
        data.status === "fallback" || !data.title || !data.priceInr
      );
      setCardOpen(true);
    } catch {
      setProductUrl(extractedUrl);
      setMerchantDomain("Store Link");
      setImageUrl(null);
      if (extractedTitle && !title.trim()) {
        setTitle(extractedTitle);
      }
      setPriceText("");
      setFallbackNotice(true);
      setCardOpen(true);
    } finally {
      setFetching(false);
    }
  }

  function handleManualEntry() {
    setErrorMessage(null);
    setFallbackNotice(false);
    setProductUrl(null);
    setMerchantDomain("Manual Entry");
    setImageUrl(null);
    setCardOpen(true);
  }

  useEffect(() => {
    if (mode === "add") {
      trackEvent("tab_viewed", { tab: "add" });
    }
  }, [mode]);

  function handleSelectStarter(starter: (typeof STARTER_DESIRES)[number]) {
    trackEvent("starter_chip_selected", { chip_label: starter.chipLabel });
    setErrorMessage(null);
    setFallbackNotice(false);
    setProductUrl(null);
    setMerchantDomain("Starter Pick");
    setImageUrl(null);
    setTitle(starter.title);
    setPriceText(String(starter.priceInr));
    setTimelinePreset(starter.days);
    setCardOpen(true);
  }

  function handleLockGoal() {
    if (!canLockGoal) {
      setErrorMessage(
        "Confirm an item name, target price (₹100–₹5,00,000), and timeline."
      );
      return;
    }

    setErrorMessage(null);
    startTransition(async () => {
      const result = await createGoalAction({
        title: title.trim(),
        productUrl,
        merchantDomain,
        imageUrl,
        targetInr,
        targetDays,
      });

      if (result?.error) {
        setErrorMessage(result.error);
      }
    });
  }

  return (
    <div
      className={`flex flex-1 flex-col justify-between px-5 ${
        mode === "onboarding" ? "pb-6 pt-5 safe-bottom" : "pb-28 pt-7"
      }`}
    >
      <div className="space-y-5">
        {/* Header */}
        <div>
          <h1 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#FAFAFA]">
            {mode === "onboarding"
              ? "What is one thing under ₹2,000 you want next?"
              : "What do you want next?"}
          </h1>
          <p className="mt-1.5 text-[14px] text-[#A1A1AA]">
            Start with something under ₹2,000 for a fast first win.
          </p>
        </div>

        {/* Link Input Bar + 1-Tap Starter Chips */}
        <div className="space-y-3">
          <form
            onSubmit={handleFetchLink}
            className="flex h-[52px] items-center gap-2 rounded-xl border border-white/[0.08] bg-[#18181B] pl-3.5 pr-1.5 focus-within:border-white/25"
          >
            <input
              type="text"
              inputMode="url"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="Paste Amazon, Nykaa, or Myntra link"
              aria-label="Product link"
              className="min-w-0 flex-1 bg-transparent text-[15px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
            />
            <button
              type="submit"
              disabled={fetching || isPending}
              className="flex h-9 shrink-0 items-center justify-center rounded-[9px] border border-white/[0.08] bg-[#121215] px-3.5 text-[13px] font-medium text-[#FAFAFA] transition-transform duration-150 hover:bg-white/[0.08] active:scale-[0.98] disabled:opacity-50"
            >
              {fetching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                "Fetch"
              )}
            </button>
          </form>

          {/* 4 Compact 1-Tap Starter Desire Chips */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
              Quick Picks
            </p>
            <div className="flex flex-wrap gap-2">
              {STARTER_DESIRES.map((starter) => {
                const isSelected =
                  cardOpen &&
                  merchantDomain === "Starter Pick" &&
                  title === starter.title;
                return (
                  <button
                    key={starter.chipLabel}
                    type="button"
                    onClick={() => handleSelectStarter(starter)}
                    className={`rounded-full border px-3 py-1.5 text-[12px] font-medium tabular-nums transition-all duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]/60 active:scale-[0.98] ${
                      isSelected
                        ? "border-[#10B981]/50 bg-[#10B981]/[0.1] text-[#FAFAFA]"
                        : "border-white/[0.08] bg-[#121215] text-[#A1A1AA] hover:text-[#FAFAFA]"
                    }`}
                  >
                    {starter.chipLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleManualEntry}
            className="text-[13px] text-[#A1A1AA] underline decoration-white/25 underline-offset-4 transition-colors hover:text-[#FAFAFA]"
          >
            No link right now? Enter item manually.
          </button>
        </div>

        {/* Product Preview & Edit Card */}
        {cardOpen && (
          <div className="space-y-4">
            <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121215] p-5">
              {fallbackNotice && (
                <p className="rounded-[10px] border border-white/[0.08] bg-[#18181B] px-3 py-2 text-[12px] leading-relaxed text-[#A1A1AA]">
                  Auto-preview was blocked by the store — confirm the name and
                  price below.
                </p>
              )}

              {/* Top Row: Thumbnail + Editable Title & Domain */}
              <div className="flex items-start gap-3.5">
                <ProductThumbnail
                  imageUrl={imageUrl}
                  alt={title || "Product preview"}
                  sizeClass="h-16 w-16"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <input
                    type="text"
                    maxLength={160}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Minimalist 10% Niacinamide Serum"
                    aria-label="Product Name"
                    className="w-full rounded-[10px] border border-white/[0.08] bg-[#18181B] px-3 py-2 text-[15px] font-medium text-[#FAFAFA] placeholder:text-[#71717A] focus:border-white/25 focus:outline-none"
                  />
                  <span className="inline-block rounded-full border border-white/[0.08] bg-[#09090B] px-2.5 py-0.5 text-[11px] font-medium text-[#71717A]">
                    {merchantDomain}
                  </span>
                </div>
              </div>

              {/* Price Row */}
              <div className="space-y-1.5">
                <label
                  htmlFor="goal-target-price"
                  className="block text-[12px] font-medium text-[#71717A]"
                >
                  Target Price (₹)
                </label>
                <div className="flex items-center gap-1.5 border-b border-white/[0.12] pb-2 focus-within:border-[#10B981]">
                  <span className="text-[24px] font-semibold tabular-nums text-[#A1A1AA]">
                    ₹
                  </span>
                  <input
                    id="goal-target-price"
                    type="text"
                    inputMode="numeric"
                    value={priceText}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^\d]/g, "");
                      setPriceText(digits.slice(0, 6));
                    }}
                    placeholder="Enter price"
                    className="w-full bg-transparent text-[24px] font-semibold tracking-tight tabular-nums text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
                  />
                </div>
              </div>

              {/* Timeline Row */}
              <div className="space-y-2">
                <span className="block text-[12px] font-medium text-[#71717A]">
                  Target Timeline
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {QUICK_TIMELINES.map((days) => {
                    const active = timelinePreset === days;
                    return (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setTimelinePreset(days)}
                        className={`h-10 rounded-[10px] border text-[13px] font-medium tabular-nums transition-all duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]/60 active:scale-[0.98] ${
                          active
                            ? "border-[#10B981]/50 bg-[#10B981]/[0.1] text-[#FAFAFA]"
                            : "border-white/[0.08] bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA]"
                        }`}
                      >
                        {days} days
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setTimelinePreset("custom")}
                    className={`h-10 rounded-[10px] border text-[13px] font-medium transition-all duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]/60 active:scale-[0.98] ${
                      timelinePreset === "custom"
                        ? "border-[#10B981]/50 bg-[#10B981]/[0.1] text-[#FAFAFA]"
                        : "border-white/[0.08] bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA]"
                    }`}
                  >
                    Custom
                  </button>
                </div>

                {timelinePreset === "custom" && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={customDaysText}
                      onChange={(e) =>
                        setCustomDaysText(
                          e.target.value.replace(/[^\d]/g, "").slice(0, 3)
                        )
                      }
                      aria-label="Custom number of days"
                      className="h-10 w-24 rounded-[10px] border border-white/[0.08] bg-[#18181B] px-3 text-[15px] font-medium tabular-nums text-[#FAFAFA] focus:border-white/25 focus:outline-none"
                    />
                    <span className="text-[13px] text-[#A1A1AA]">
                      days (1–365)
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Connected Anti-Debt Math Strip */}
            {targetInr >= 100 && targetDays >= 1 && (
              <div className="grid grid-cols-2 divide-x divide-white/[0.08] rounded-2xl border border-white/[0.08] bg-[#121215]">
                <div className="p-4">
                  <p className="text-[16px] font-semibold tabular-nums text-[#10B981]">
                    {formatInr(dailyPaceInr)} / day
                  </p>
                  <p className="mt-1 text-[12px] leading-snug text-[#A1A1AA] tabular-nums">
                    {leakHint} · park {formatInr(dailyPaceInr)}/day in{" "}
                    {parkingLabel} · yours in {targetDays}{" "}
                    {targetDays === 1 ? "day" : "days"}.
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-[16px] font-semibold tabular-nums text-[#EF4444]">
                    ~{formatInr(avoidedCostInr)}+ avoided
                  </p>
                  <p className="mt-1 text-[12px] leading-snug text-[#A1A1AA]">
                    vs. 45% APR student loan apps
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-[13px] text-[#FAFAFA]"
          >
            {errorMessage}
          </div>
        )}
      </div>

      {/* Sticky Bottom CTA */}
      <div className="pt-6">
        <button
          type="button"
          onClick={handleLockGoal}
          disabled={!canLockGoal || isPending}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] text-[15px] font-semibold text-[#09090B] transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-30"
        >
          {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{isPending ? "Locking Goal..." : "Lock This Goal"}</span>
        </button>
      </div>
    </div>
  );
}
