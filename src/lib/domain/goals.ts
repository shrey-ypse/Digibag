import { z } from "zod";

export const GOAL_STATUSES = [
  "active",
  "unlocked",
  "bought_0_fee",
  "withdrawn_cash",
] as const;

export type GoalStatus = (typeof GOAL_STATUSES)[number];

export interface GoalRecord {
  id: string;
  user_id: string;
  title: string;
  product_url: string | null;
  merchant_domain: string;
  image_url: string | null;
  target_paise: number;
  saved_paise: number;
  target_days: number;
  status: GoalStatus;
  unlocked_at: string | null;
  completed_at: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export const createGoalSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter an item name.")
    .max(160, "Keep the item name under 160 characters."),
  productUrl: z
    .string()
    .trim()
    .max(2048)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null))
    .refine(
      (val) => val === null || /^https?:\/\//i.test(val),
      "Product link must start with http:// or https://"
    ),
  merchantDomain: z
    .string()
    .trim()
    .max(120)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : "Manual Entry")),
  imageUrl: z
    .string()
    .trim()
    .max(2048)
    .optional()
    .nullable()
    .transform((val) => {
      if (!val || val.length === 0) return null;
      return /^https:\/\//i.test(val) ? val : null;
    }),
  targetInr: z
    .number()
    .int("Enter a whole rupee amount.")
    .min(100, "Minimum goal is ₹100.")
    .max(500000, "Maximum goal is ₹5,00,000."),
  targetDays: z
    .number()
    .int("Timeline must be a whole number of days.")
    .min(1, "Minimum timeline is 1 day.")
    .max(365, "Maximum timeline is 365 days."),
});

export type CreateGoalInput = z.infer<typeof createGoalSchema>;

export const logDepositSchema = z.object({
  goalId: z.string().uuid("Invalid goal."),
  amountInr: z
    .number()
    .int("Enter a whole rupee amount.")
    .min(10, "Minimum drop is ₹10.")
    .max(50000, "Maximum single drop is ₹50,000."),
  idempotencyKey: z.string().uuid("Invalid request key."),
});

export type LogDepositInput = z.infer<typeof logDepositSchema>;

const inrFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

export function formatInrFromPaise(paise: number): string {
  const rupees = Math.round(paise / 100);
  return `₹${inrFormatter.format(rupees)}`;
}

export function formatInr(rupees: number): string {
  return `₹${inrFormatter.format(Math.round(rupees))}`;
}

/**
 * Estimates the extra cost of buying the same item on a typical ~45% APR
 * micro-loan / student BNPL plan (upfront processing fee + 18% GST on fee + interest),
 * matching the ₹600 -> ~₹120+ benchmark in PRD_V1 / SCREENS_V1.
 */
export function estimateMicroLoanCostInr(principalInr: number): number {
  if (principalInr <= 0) return 0;
  // ~15% typical short-tenure interest + processing fee + GST on fee, minimum ₹50 on small loans
  return Math.max(50, Math.round(principalInr * 0.2));
}

export function calculateAntiDebtPreview(
  targetInr: number,
  targetDays: number
): {
  dailyPaceInr: number;
  avoidedCostInr: number;
} {
  const safeTarget = Math.max(0, Math.round(targetInr));
  const safeDays = Math.max(1, Math.round(targetDays));
  const dailyPaceInr = Math.max(1, Math.ceil(safeTarget / safeDays));
  const avoidedCostInr = estimateMicroLoanCostInr(safeTarget);

  return {
    dailyPaceInr,
    avoidedCostInr,
  };
}

export function getTodayIstDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function computeIstStreak(
  distinctDates: string[],
  now: Date = new Date()
): number {
  if (distinctDates.length === 0) return 0;

  const uniqueDesc = Array.from(new Set(distinctDates)).sort((a, b) =>
    b.localeCompare(a)
  );
  const todayIst = getTodayIstDateString(now);
  const yesterdayIst = shiftIsoDate(todayIst, -1);

  let expectedDate = uniqueDesc.includes(todayIst) ? todayIst : yesterdayIst;
  let streak = 0;

  for (const day of uniqueDesc) {
    if (day > expectedDate) continue;
    if (day !== expectedDate) break;
    streak += 1;
    expectedDate = shiftIsoDate(expectedDate, -1);
  }

  return streak;
}

export function computeLongestIstStreak(distinctDates: string[]): number {
  if (distinctDates.length === 0) return 0;

  const uniqueAsc = Array.from(new Set(distinctDates)).sort((a, b) =>
    a.localeCompare(b)
  );

  let longest = 1;
  let current = 1;

  for (let i = 1; i < uniqueAsc.length; i += 1) {
    const prevPlusOne = shiftIsoDate(uniqueAsc[i - 1], 1);
    if (uniqueAsc[i] === prevPlusOne) {
      current += 1;
      if (current > longest) longest = current;
    } else {
      current = 1;
    }
  }

  return longest;
}

export function isSafeHttpUrl(rawUrl: string | null | undefined): rawUrl is string {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function extractUrlAndShareTitle(rawInput: string): {
  url: string | null;
  extractedTitle: string | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { url: null, extractedTitle: null };
  }

  const httpMatch = trimmed.match(/(https?:\/\/[^\s"'<>]+)/i);
  let rawMatchedToken: string | null = httpMatch?.[1] ?? null;
  let candidateUrl: string | null = null;

  if (rawMatchedToken) {
    const cleaned = rawMatchedToken.replace(/[.,);\]!?"']+$/, "");
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        candidateUrl = parsed.toString();
      }
    } catch {
      candidateUrl = null;
    }
  } else {
    // Handle bare domain like amzn.in/d/xyz or nykaa.com/p/123
    const bareMatch = trimmed.match(
      /\b([a-z0-9-]+(?:\.[a-z0-9-]+)+\/[^\s"'<>]*)/i
    );
    if (bareMatch?.[1]) {
      rawMatchedToken = bareMatch[1];
      const cleaned = rawMatchedToken.replace(/[.,);\]!?"']+$/, "");
      try {
        const parsed = new URL(`https://${cleaned}`);
        candidateUrl = parsed.toString();
      } catch {
        candidateUrl = null;
      }
    }
  }

  if (!candidateUrl || !rawMatchedToken) {
    return { url: null, extractedTitle: null };
  }

  let surrounding = trimmed
    .replace(rawMatchedToken, " ")
    .replace(/\s+/g, " ")
    .trim();

  surrounding = surrounding
    .replace(
      /^(?:check out this product(?: on [a-z]+)?|take a look at this(?: on [a-z]+)?|limited-time deal|deal of the day)\s*[:\-–|]*\s*/i,
      ""
    )
    .replace(/^[\s:\-–|,]+|[\s:\-–|,]+$/g, "")
    .trim();

  const extractedTitle =
    surrounding.length >= 3 ? surrounding.slice(0, 160) : null;

  return {
    url: candidateUrl,
    extractedTitle,
  };
}

export interface DynamicDailyPace {
  remainingDays: number;
  remainingPaise: number;
  dailyPacePaise: number;
  todayTargetPaise: number;
  todayTargetHit: boolean;
}

function toIstDateString(dateInput: string | Date): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * Computes live remaining daily pace and whether today's start-of-day target has been hit.
 */
export function computeDynamicDailyPace(
  goal: Pick<GoalRecord, "target_paise" | "saved_paise" | "target_days" | "created_at">,
  todayIstDate: string,
  todaySavedPaise: number
): DynamicDailyPace {
  const createdIst = toIstDateString(goal.created_at);
  const createdMs = Date.parse(`${createdIst}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIstDate}T00:00:00Z`);
  const elapsedDays = Math.max(
    0,
    Math.floor((todayMs - createdMs) / (24 * 60 * 60 * 1000))
  );
  const remainingDays = Math.max(1, goal.target_days - elapsedDays);
  const remainingPaise = Math.max(0, goal.target_paise - goal.saved_paise);
  const dailyPacePaise = Math.ceil(remainingPaise / remainingDays);

  const startOfDaySavedPaise = Math.max(0, goal.saved_paise - todaySavedPaise);
  const startOfDayRemainingPaise = Math.max(
    0,
    goal.target_paise - startOfDaySavedPaise
  );
  const todayTargetPaise = Math.ceil(startOfDayRemainingPaise / remainingDays);
  const todayTargetHit =
    todayTargetPaise > 0 && todaySavedPaise >= todayTargetPaise;

  return {
    remainingDays,
    remainingPaise,
    dailyPacePaise,
    todayTargetPaise,
    todayTargetHit,
  };
}
