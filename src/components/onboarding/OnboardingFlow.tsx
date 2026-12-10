"use client";

import { useState, useTransition } from "react";
import { ChevronLeft, Check, Loader2 } from "lucide-react";
import { OnboardingProgressBar } from "@/components/onboarding/OnboardingProgressBar";
import {
  INCOME_RHYTHMS,
  LOAN_EXPOSURES,
  MONEY_LEAKS,
  PARKING_SPOTS,
  type IncomeRhythm,
  type LoanExposure,
  type MoneyLeak,
  type ParkingSpot,
} from "@/lib/domain/onboarding";
import { completeOnboardingAction } from "@/app/actions/onboarding";

interface OnboardingFlowProps {
  initialIncomeRhythm: IncomeRhythm | null;
  initialLoanExposure: LoanExposure | null;
  initialMoneyLeak: MoneyLeak | null;
  initialParkingSpot: ParkingSpot | null;
}

export function OnboardingFlow({
  initialIncomeRhythm,
  initialLoanExposure,
  initialMoneyLeak,
  initialParkingSpot,
}: OnboardingFlowProps) {
  const [step, setStep] = useState<2 | 3>(2);
  const [incomeRhythm, setIncomeRhythm] = useState<IncomeRhythm | null>(
    initialIncomeRhythm
  );
  const [loanExposure, setLoanExposure] = useState<LoanExposure | null>(
    initialLoanExposure
  );
  const [moneyLeak, setMoneyLeak] = useState<MoneyLeak | null>(
    initialMoneyLeak
  );
  const [parkingSpot, setParkingSpot] = useState<ParkingSpot | null>(
    initialParkingSpot
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canContinueStep2 = Boolean(incomeRhythm && loanExposure);
  const canSubmitStep3 = Boolean(moneyLeak && parkingSpot);

  function handleStep2Continue() {
    if (!canContinueStep2) return;
    setErrorMessage(null);
    setStep(3);
  }

  function handleStep3Submit() {
    if (!incomeRhythm || !loanExposure || !moneyLeak || !parkingSpot) {
      setErrorMessage("Please choose one option for each question.");
      return;
    }

    setErrorMessage(null);
    startTransition(async () => {
      const result = await completeOnboardingAction({
        incomeRhythm,
        loanExposure,
        moneyLeak,
        parkingSpot,
      });

      if (result?.error) {
        setErrorMessage(result.error);
      }
    });
  }

  return (
    <div className="flex flex-1 flex-col">
      <OnboardingProgressBar step={step} />

      {/* Top Chrome */}
      <header className="flex items-center justify-between px-5 pt-4">
        <div className="flex items-center">
          {step === 3 ? (
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setStep(2);
              }}
              aria-label="Back to step 2"
              className="-ml-2 flex h-9 w-9 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-[#121215] hover:text-[#FAFAFA]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          ) : (
            <span className="select-none bg-transparent text-[14px] font-medium text-[#71717A]">
              DigiBag
            </span>
          )}
        </div>
        <span className="select-none text-[12px] font-medium tabular-nums text-[#71717A]">
          {step} of 4
        </span>
      </header>

      {/* Main Content */}
      <main className="flex flex-1 flex-col justify-between px-5 pb-6 pt-5 safe-bottom">
        {step === 2 ? (
          <>
            <div className="space-y-6">
              <h1 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em] text-[#FAFAFA]">
                Quick setup so we tailor this to you.
              </h1>

              {/* Question 1 */}
              <div className="space-y-2.5">
                <p className="text-[14px] text-[#A1A1AA]">
                  How does money usually hit your account?
                </p>
                <div
                  className="space-y-2.5"
                  role="radiogroup"
                  aria-label="Cash flow rhythm"
                >
                  {INCOME_RHYTHMS.map((option) => {
                    const selected = incomeRhythm === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setIncomeRhythm(option.value)}
                        className={`flex min-h-[52px] w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-[15px] transition-all duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]/60 active:scale-[0.98] ${
                          selected
                            ? "border-[#10B981]/50 bg-[#10B981]/[0.08] text-[#FAFAFA]"
                            : "border-white/[0.08] bg-[#121215] text-[#FAFAFA] hover:bg-[#18181B]"
                        }`}
                      >
                        <span className="pr-3">{option.label}</span>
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
              </div>

              {/* Question 2 */}
              <div className="space-y-2.5">
                <p className="text-[14px] text-[#A1A1AA]">
                  Ever used student loan or BNPL apps (mPokket, Slice, Snapmint)?
                </p>
                <div
                  className="space-y-2.5"
                  role="radiogroup"
                  aria-label="Loan exposure"
                >
                  {LOAN_EXPOSURES.map((option) => {
                    const selected = loanExposure === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setLoanExposure(option.value)}
                        className={`flex min-h-[52px] w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-[15px] transition-all duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]/60 active:scale-[0.98] ${
                          selected
                            ? "border-[#10B981]/50 bg-[#10B981]/[0.08] text-[#FAFAFA]"
                            : "border-white/[0.08] bg-[#121215] text-[#FAFAFA] hover:bg-[#18181B]"
                        }`}
                      >
                        <span className="pr-3">{option.label}</span>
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
              </div>
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={handleStep2Continue}
                disabled={!canContinueStep2}
                className="flex h-12 w-full items-center justify-center rounded-xl bg-[#FAFAFA] text-[15px] font-semibold text-[#09090B] transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-30"
              >
                Continue
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-6">
              {/* Question 3: Money Leak */}
              <div className="space-y-2.5">
                <p className="text-[14px] text-[#A1A1AA]">
                  Where does ₹500 usually vanish first?
                </p>
                <div
                  className="grid grid-cols-2 gap-2.5"
                  role="radiogroup"
                  aria-label="Primary money leak"
                >
                  {MONEY_LEAKS.map((option) => {
                    const selected = moneyLeak === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setMoneyLeak(option.value)}
                        className={`flex min-h-[48px] items-center justify-center rounded-xl border px-3 py-2.5 text-center text-[14px] font-medium leading-snug transition-all duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]/60 active:scale-[0.98] ${
                          selected
                            ? "border-[#10B981]/50 bg-[#10B981]/[0.08] text-[#FAFAFA]"
                            : "border-white/[0.08] bg-[#121215] text-[#FAFAFA] hover:bg-[#18181B]"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Question 4 */}
              <div className="space-y-2.5">
                <p className="text-[14px] text-[#A1A1AA]">
                  Where will you park your real cash during this beta?
                </p>
                <div
                  className="space-y-2.5"
                  role="radiogroup"
                  aria-label="Real-cash parking spot"
                >
                  {PARKING_SPOTS.map((spot) => {
                    const selected = parkingSpot === spot.value;
                    return (
                      <button
                        key={spot.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setParkingSpot(spot.value)}
                        className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition-all duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#10B981]/60 active:scale-[0.98] ${
                          selected
                            ? "border-[#10B981]/50 bg-[#10B981]/[0.08]"
                            : "border-white/[0.08] bg-[#121215] hover:bg-[#18181B]"
                        }`}
                      >
                        <div className="pr-3">
                          <div className="text-[15px] font-medium text-[#FAFAFA]">
                            {spot.label}
                          </div>
                          <div className="mt-0.5 text-[13px] text-[#A1A1AA]">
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
              </div>

              {/* Honest Beta Callout */}
              <div className="rounded-xl border border-white/[0.08] bg-[#121215] px-4 py-3 text-[12px] leading-relaxed text-[#A1A1AA]">
                Version 1 never touches your bank account. Move cash to your
                chosen spot, then tap to log it inside your vault here.
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-[13px] text-[#FAFAFA]"
                >
                  {errorMessage}
                </div>
              )}
            </div>

            <div className="pt-6">
              <button
                type="button"
                onClick={handleStep3Submit}
                disabled={!canSubmitStep3 || isPending}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] text-[15px] font-semibold text-[#09090B] transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-30"
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{isPending ? "Saving..." : "Set My First Goal"}</span>
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
