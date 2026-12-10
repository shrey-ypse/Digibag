import { z } from "zod";

export const INCOME_RHYTHMS = [
  {
    value: "fixed_allowance",
    label: "Fixed monthly allowance",
  },
  {
    value: "irregular_gigs",
    label: "Irregular gigs or side hustle",
  },
  {
    value: "mixed_upi_drain",
    label: "Mix of both — vanishes fast on UPI",
  },
] as const;

export const LOAN_EXPOSURES = [
  {
    value: "currently_using",
    label: "Currently using one",
  },
  {
    value: "used_before",
    label: "Used one before",
  },
  {
    value: "never",
    label: "Never touched them",
  },
] as const;

export const MONEY_LEAKS = [
  {
    value: "swiggy_zomato",
    label: "Swiggy / Zomato",
    actionHint: "Skip 1 Swiggy order a week",
  },
  {
    value: "blinkit_zepto",
    label: "Blinkit / Zepto",
    actionHint: "Skip 1 quick-commerce cart",
  },
  {
    value: "chai_outings",
    label: "Chai & outings",
    actionHint: "Skip 2 chai runs a week",
  },
  {
    value: "random_upi",
    label: "Random UPI scans",
    actionHint: "Pause 1 random QR scan a day",
  },
  {
    value: "impulse_shopping",
    label: "Impulse shopping",
    actionHint: "Skip 1 impulse cart a week",
  },
  {
    value: "other",
    label: "Other",
    actionHint: "Redirect 1 impulse spend",
  },
] as const;

export const PARKING_SPOTS = [
  {
    value: "secondary_bank",
    label: "Secondary Bank Account",
    shortLabel: "Secondary Bank A/C",
    subtitle: "Best for zero UPI temptation",
  },
  {
    value: "upi_lite",
    label: "UPI Lite",
    shortLabel: "UPI Lite",
    subtitle: "Separated from your main bank balance",
  },
  {
    value: "physical_cash",
    label: "Physical Cash / Drawer",
    shortLabel: "Physical Cash",
    subtitle: "Old-school cash kept out of reach",
  },
] as const;

export type IncomeRhythm = (typeof INCOME_RHYTHMS)[number]["value"];
export type LoanExposure = (typeof LOAN_EXPOSURES)[number]["value"];
export type MoneyLeak = (typeof MONEY_LEAKS)[number]["value"];
export type ParkingSpot = (typeof PARKING_SPOTS)[number]["value"];

export const onboardingSchema = z.object({
  incomeRhythm: z.enum([
    "fixed_allowance",
    "irregular_gigs",
    "mixed_upi_drain",
  ]),
  loanExposure: z.enum(["currently_using", "used_before", "never"]),
  moneyLeak: z.enum([
    "swiggy_zomato",
    "blinkit_zepto",
    "chai_outings",
    "random_upi",
    "impulse_shopping",
    "other",
  ]),
  parkingSpot: z.enum(["secondary_bank", "upi_lite", "physical_cash"]),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export interface UserProfile {
  id: string;
  email: string;
  income_rhythm: IncomeRhythm | null;
  loan_exposure: LoanExposure | null;
  money_leak: MoneyLeak | null;
  desire_category: string | null;
  parking_spot: ParkingSpot | null;
  onboarding_completed_at: string | null;
  first_goal_completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export function getIncomeLabel(value: IncomeRhythm | null): string {
  return (
    INCOME_RHYTHMS.find((item) => item.value === value)?.label ?? "Not set"
  );
}

export function getLoanLabel(value: LoanExposure | null): string {
  return (
    LOAN_EXPOSURES.find((item) => item.value === value)?.label ?? "Not set"
  );
}

export function getMoneyLeakLabel(value: MoneyLeak | null): string | null {
  return MONEY_LEAKS.find((item) => item.value === value)?.label ?? null;
}

export function getMoneyLeakActionHint(value: MoneyLeak | null): string {
  return (
    MONEY_LEAKS.find((item) => item.value === value)?.actionHint ??
    "Skip 1 impulse spend"
  );
}

export function getParkingSpotInfo(value: ParkingSpot | null) {
  return (
    PARKING_SPOTS.find((item) => item.value === value) ?? {
      value: "secondary_bank" as const,
      label: "Not set",
      shortLabel: "your vault",
      subtitle: "",
    }
  );
}
