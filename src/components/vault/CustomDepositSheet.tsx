"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { formatInr } from "@/lib/domain/goals";

interface CustomDepositSheetProps {
  open: boolean;
  goalTitle: string;
  submitting: boolean;
  onClose: () => void;
  onSubmitAmount: (amountInr: number) => void;
}

const QUICK_CHIPS = [150, 250, 500] as const;

export function CustomDepositSheet({
  open,
  goalTitle,
  submitting,
  onClose,
  onSubmitAmount,
}: CustomDepositSheetProps) {
  const [amountText, setAmountText] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setAmountText("");
      setValidationError(null);
    }
  }, [open]);

  if (!open) return null;

  const parsedAmount = Number.parseInt(amountText.replace(/[^\d]/g, ""), 10);
  const amountInr = Number.isFinite(parsedAmount) ? parsedAmount : 0;

  function handleConfirm() {
    if (amountInr < 10 || amountInr > 50000) {
      setValidationError("Enter an amount between ₹10 and ₹50,000.");
      return;
    }
    setValidationError(null);
    onSubmitAmount(amountInr);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Custom deposit"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-[430px] rounded-t-2xl border-t border-x border-white/[0.08] bg-[#121215] px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle */}
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12px] font-medium uppercase tracking-wider text-[#71717A]">
              Custom Drop
            </p>
            <p className="mt-0.5 truncate text-[15px] font-medium text-[#FAFAFA]">
              {goalTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close custom deposit"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#71717A] hover:bg-[#18181B] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Large Centered Rupee Input */}
        <div className="my-6 flex items-center justify-center gap-1 border-b border-white/[0.12] pb-3 focus-within:border-[#10B981]">
          <span className="text-[32px] font-semibold tabular-nums text-[#A1A1AA]">
            ₹
          </span>
          <input
            type="text"
            inputMode="numeric"
            autoFocus
            value={amountText}
            onChange={(e) => {
              setValidationError(null);
              setAmountText(e.target.value.replace(/[^\d]/g, "").slice(0, 5));
            }}
            placeholder="0"
            aria-label="Custom deposit amount in rupees"
            className="w-36 bg-transparent text-center text-[36px] font-semibold tracking-tight tabular-nums text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
          />
        </div>

        {/* Quick Chips */}
        <div className="grid grid-cols-3 gap-2">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={submitting}
              onClick={() => {
                setValidationError(null);
                setAmountText(String(chip));
              }}
              className="h-10 rounded-[10px] border border-white/[0.08] bg-[#18181B] text-[14px] font-medium tabular-nums text-[#FAFAFA] transition-transform duration-150 hover:bg-white/[0.08] active:scale-[0.98]"
            >
              +{formatInr(chip)}
            </button>
          ))}
        </div>

        {validationError && (
          <p className="mt-3 text-center text-[13px] text-[#EF4444]">
            {validationError}
          </p>
        )}

        <button
          type="button"
          onClick={handleConfirm}
          disabled={submitting || amountInr < 10}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] text-[15px] font-semibold text-[#09090B] transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-30"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>
            {submitting
              ? "Logging..."
              : amountInr >= 10
                ? `Log ${formatInr(amountInr)}`
                : "Log Deposit"}
          </span>
        </button>
      </div>
    </div>
  );
}
