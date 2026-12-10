interface OnboardingProgressBarProps {
  step: 2 | 3 | 4;
}

const PROGRESS_WIDTH: Record<2 | 3 | 4, string> = {
  2: "50%",
  3: "75%",
  4: "100%",
};

export function OnboardingProgressBar({ step }: OnboardingProgressBarProps) {
  return (
    <div className="w-full shrink-0 pt-[env(safe-area-inset-top)]">
      <div
        className="h-[2px] w-full overflow-hidden bg-white/[0.08]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={step === 2 ? 50 : step === 3 ? 75 : 100}
      >
        <div
          className="h-full bg-[#10B981] transition-all duration-300 ease-out"
          style={{ width: PROGRESS_WIDTH[step] }}
        />
      </div>
    </div>
  );
}
