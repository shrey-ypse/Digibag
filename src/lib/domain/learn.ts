import type { LoanExposure } from "@/lib/domain/onboarding";

export type LearnCardSlug =
  | "cibil_wreck"
  | "apr_math"
  | "upi_drain"
  | "digital_gold_gst"
  | "ten_day_rule";

export interface LearnCardContent {
  slug: LearnCardSlug;
  title: string;
  stat: string;
  tone: "warning" | "savings";
  bullets: readonly [string, string, string];
}

export interface OrderedLearnCard extends LearnCardContent {
  pickedForYou: boolean;
}

const CARDS_BY_SLUG: Record<LearnCardSlug, LearnCardContent> = {
  cibil_wreck: {
    slug: "cibil_wreck",
    title: "How a ₹2,000 Student Loan Wrecks a 750 CIBIL Score",
    stat: "One 30-day missed payment can stay on your credit report for years.",
    tone: "warning",
    bullets: [
      "Every regulated micro-loan app reports straight to CIBIL and Experian—even a ₹1,000 college loan.",
      "Missing a single due date during semester exams adds a negative DPD (Days Past Due) mark before you even graduate.",
      "A bruised score makes future education loans, credit cards, and even first-job fintech checks harder and costlier.",
    ],
  },
  apr_math: {
    slug: "apr_math",
    title: 'The Real Math Behind "2% Per Month" Loan Apps',
    stat: "2% monthly + processing fee + GST easily crosses 45% effective APR.",
    tone: "warning",
    bullets: [
      "Apps advertise small monthly rates while charging 2%–5% upfront processing fees plus 18% GST on fees.",
      "Borrowing ₹2,000 for lifestyle wants often means paying ₹2,350–₹2,600 back if you roll it over.",
      "Waiting 14 days to save ₹150/day gives you the exact same item while keeping every rupee yours.",
    ],
  },
  upi_drain: {
    slug: "upi_drain",
    title: "Why UPI Drains Pocket Money (And the 2-Account Trick)",
    stat: 'Frictionless QR scans remove the brain\'s natural "pain of paying."',
    tone: "savings",
    bullets: [
      "Cash physically leaves your hand; a 3-second UPI scan feels invisible, turning ₹500 into ten ₹50 snacks in 48 hours.",
      "Separating your daily spending balance from a non-UPI parking spot immediately breaks impulse erosion.",
      "Locking ₹50 the moment you earn it makes your brain treat it as already spoken for.",
    ],
  },
  digital_gold_gst: {
    slug: "digital_gold_gst",
    title: "Digital Gold 3% GST vs. Zero-Loss Cash Vaults",
    stat: "Short-term digital gold saving starts ~5%–6% in the red on Day 1.",
    tone: "warning",
    bullets: [
      "Buying 24K digital gold incurs a mandatory 3% government GST plus a 2%–3% buy-sell spread.",
      "That works fine if you hold for 3+ years—but for a 14-day ₹600 serum goal, you lose ₹30–₹35 instantly.",
      "Short-term desires belong in cash-preserved vaults where ₹600 saved equals ₹600 spent.",
    ],
  },
  ten_day_rule: {
    slug: "ten_day_rule",
    title: "The 10-Day Rule: Turning Saved Change Into Your First ₹10,000",
    stat: "₹50/day isn't small—it's ₹18,250 a year.",
    tone: "savings",
    bullets: [
      "Once you prove you can save ₹50/day for sneakers or skincare, the hardest part (the daily habit) is already solved.",
      "Whenever a product drops in price while you're saving, route the leftover ₹100–₹300 into a long-term index or liquid fund.",
      "That single habit shifts you from paying 45% interest to earning compounding returns.",
    ],
  },
};

export function getOrderedLearnCards(
  loanExposure: LoanExposure | null
): OrderedLearnCard[] {
  const hasDebtExposure =
    loanExposure === "currently_using" || loanExposure === "used_before";

  const order: LearnCardSlug[] = hasDebtExposure
    ? ["cibil_wreck", "apr_math", "upi_drain", "digital_gold_gst", "ten_day_rule"]
    : ["upi_drain", "digital_gold_gst", "ten_day_rule", "cibil_wreck", "apr_math"];

  const pinned = new Set<LearnCardSlug>(
    hasDebtExposure
      ? ["cibil_wreck", "apr_math"]
      : ["upi_drain", "digital_gold_gst"]
  );

  return order.map((slug) => ({
    ...CARDS_BY_SLUG[slug],
    pickedForYou: pinned.has(slug),
  }));
}
