"use client";

import { useEffect, useState } from "react";
import { trackEvent } from "@/lib/client/events";
import { Check, ChevronDown } from "lucide-react";
import { toggleLearnCardAction } from "@/app/actions/learn";
import type { LearnCardSlug, OrderedLearnCard } from "@/lib/domain/learn";

interface LearnCardsListProps {
  cards: OrderedLearnCard[];
  initialAcknowledgedSlugs: LearnCardSlug[];
}

export function LearnCardsList({
  cards,
  initialAcknowledgedSlugs,
}: LearnCardsListProps) {
  const [expandedSlug, setExpandedSlug] = useState<LearnCardSlug | null>(
    cards[0]?.slug ?? null
  );

  useEffect(() => {
    trackEvent("tab_viewed", { tab: "learn" });
  }, []);
  const [acknowledged, setAcknowledged] = useState<Set<LearnCardSlug>>(
    () => new Set(initialAcknowledgedSlugs)
  );
  const [pendingSlug, setPendingSlug] = useState<LearnCardSlug | null>(null);

  async function handleToggleGotIt(slug: LearnCardSlug) {
    if (pendingSlug === slug) return;

    const wasAck = acknowledged.has(slug);
    setPendingSlug(slug);

    // Optimistic update
    setAcknowledged((prev) => {
      const next = new Set(prev);
      if (wasAck) next.delete(slug);
      else next.add(slug);
      return next;
    });

    const result = await toggleLearnCardAction({ cardSlug: slug });
    if (result.error) {
      // Revert on failure
      setAcknowledged((prev) => {
        const next = new Set(prev);
        if (wasAck) next.add(slug);
        else next.delete(slug);
        return next;
      });
    } else if (typeof result.acknowledged === "boolean") {
      setAcknowledged((prev) => {
        const next = new Set(prev);
        if (result.acknowledged) next.add(slug);
        else next.delete(slug);
        return next;
      });
    }

    setPendingSlug(null);
  }

  return (
    <div className="space-y-3">
      {cards.map((card) => {
        const isExpanded = expandedSlug === card.slug;
        const isAck = acknowledged.has(card.slug);

        return (
          <article
            key={card.slug}
            className="rounded-2xl border border-white/[0.08] bg-[#121215] transition-colors"
          >
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => {
                const willExpand = !isExpanded;
                setExpandedSlug((prev) =>
                  prev === card.slug ? null : card.slug
                );
                if (willExpand) {
                  trackEvent("learn_card_expanded", { card_slug: card.slug });
                }
              }}
              className="flex w-full items-start justify-between gap-3 p-5 text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]/60 rounded-2xl"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                {card.pickedForYou && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#18181B] px-2.5 py-0.5 text-[11px] font-medium text-[#A1A1AA]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                    <span>Picked for you</span>
                  </span>
                )}

                <h2
                  className={`text-[16px] font-medium leading-snug text-[#FAFAFA] transition-opacity ${
                    isAck ? "opacity-60" : "opacity-100"
                  }`}
                >
                  {card.title}
                </h2>

                <p
                  className={`text-[13px] leading-snug ${
                    card.tone === "savings"
                      ? "text-[#10B981]"
                      : "text-[#EF4444]"
                  }`}
                >
                  {card.stat}
                </p>
              </div>

              <ChevronDown
                className={`mt-1 h-4 w-4 shrink-0 text-[#71717A] transition-transform duration-200 ${
                  isExpanded ? "rotate-180" : ""
                }`}
              />
            </button>

            {isExpanded && (
              <div className="border-t border-white/[0.08] px-5 pb-5 pt-4">
                <ul className="space-y-2.5 text-[14px] leading-relaxed text-[#D4D4D8]">
                  {card.bullets.map((bullet, idx) => (
                    <li key={idx} className="flex gap-2.5">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#71717A]" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    disabled={pendingSlug === card.slug}
                    onClick={() => handleToggleGotIt(card.slug)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-medium transition-all duration-150 active:scale-[0.98] ${
                      isAck
                        ? "border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]"
                        : "border-white/[0.08] bg-[#18181B] text-[#FAFAFA] hover:bg-white/[0.08]"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{isAck ? "Got it" : "Got it"}</span>
                  </button>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
