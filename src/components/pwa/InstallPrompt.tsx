"use client";

import { useEffect, useState } from "react";
import { trackEvent } from "@/lib/client/events";
import { Download, Share, Smartphone, X } from "lucide-react";
import {
  getInstallSnapshot,
  initInstallListeners,
  INSTALL_DISMISSED_KEY,
  subscribeInstallState,
  triggerNativeInstallPrompt,
  type InstallSnapshot,
} from "@/lib/client/install-store";

interface InstallPromptProps {
  variant: "profile" | "vault";
  onVaultVisibilityChange?: (visible: boolean) => void;
}

export function InstallPrompt({
  variant,
  onVaultVisibilityChange,
}: InstallPromptProps) {
  const [snapshot, setSnapshot] = useState<InstallSnapshot>({
    mounted: false,
    isStandalone: false,
    isIosSafari: false,
    hasNativePrompt: false,
  });
  const [dismissed, setDismissed] = useState(false);
  const [iosSheetOpen, setIosSheetOpen] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    initInstallListeners();
    try {
      if (localStorage.getItem(INSTALL_DISMISSED_KEY) === "1") {
        setDismissed(true);
      }
    } catch {
      // Ignore storage failures
    }

    const update = () => setSnapshot(getInstallSnapshot());
    update();
    return subscribeInstallState(update);
  }, []);

  const shouldRenderVault =
    snapshot.mounted &&
    !snapshot.isStandalone &&
    !dismissed &&
    (snapshot.hasNativePrompt || snapshot.isIosSafari);

  useEffect(() => {
    if (variant === "vault" && onVaultVisibilityChange) {
      onVaultVisibilityChange(shouldRenderVault);
    }
  }, [variant, shouldRenderVault, onVaultVisibilityChange]);

  if (!snapshot.mounted || snapshot.isStandalone) {
    return null;
  }

  if (variant === "vault" && !shouldRenderVault) {
    return null;
  }

  function handleDismissVault() {
    trackEvent("install_prompt_action", { action: "dismissed" });
    setDismissed(true);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage failures
    }
  }

  async function handleNativeInstall() {
    if (installing) return;
    setInstalling(true);
    try {
      const outcome = await triggerNativeInstallPrompt();
      trackEvent("install_prompt_action", {
        action: outcome === "accepted" ? "installed" : "native_prompt",
      });
    } finally {
      setInstalling(false);
    }
  }

  const iosBottomSheet = iosSheetOpen ? (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Add DigiBag to Home Screen"
      onClick={() => setIosSheetOpen(false)}
    >
      <div
        className="w-full max-w-[430px] rounded-t-2xl border-t border-x border-white/[0.08] bg-[#121215] px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-wider text-[#71717A]">
              iPhone / iPad
            </p>
            <h3 className="mt-0.5 text-[18px] font-semibold text-[#FAFAFA]">
              Add DigiBag to Home Screen
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setIosSheetOpen(false)}
            aria-label="Close instructions"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#71717A] hover:bg-[#18181B] hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="mt-5 space-y-3 text-[14px] text-[#FAFAFA]">
          <li className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#18181B] px-3.5 py-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#10B981]/15 text-[12px] font-semibold tabular-nums text-[#10B981]">
              1
            </span>
            <span className="flex-1 text-[#D4D4D8]">
              Tap the <Share className="mx-1 inline h-4 w-4 text-[#FAFAFA]" />{" "}
              <strong className="font-medium text-[#FAFAFA]">Share</strong> icon
              at the bottom of Safari
            </span>
          </li>
          <li className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#18181B] px-3.5 py-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#10B981]/15 text-[12px] font-semibold tabular-nums text-[#10B981]">
              2
            </span>
            <span className="flex-1 text-[#D4D4D8]">
              Tap{" "}
              <strong className="font-medium text-[#FAFAFA]">
                &quot;Add to Home Screen&quot;
              </strong>
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={() => setIosSheetOpen(false)}
          className="mt-5 flex h-11 w-full items-center justify-center rounded-xl bg-[#FAFAFA] text-[14px] font-semibold text-[#09090B] transition-transform duration-150 active:scale-[0.98]"
        >
          Got it
        </button>
      </div>
    </div>
  ) : null;

  if (variant === "vault") {
    return (
      <>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#121215] px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Smartphone className="h-4 w-4 shrink-0 text-[#10B981]" />
            <span className="truncate text-[13px] font-medium text-[#FAFAFA]">
              Install DigiBag on your phone
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {snapshot.hasNativePrompt ? (
              <button
                type="button"
                disabled={installing}
                onClick={handleNativeInstall}
                className="rounded-lg bg-[#10B981] px-3 py-1.5 text-[12px] font-semibold text-[#09090B] transition-transform duration-150 active:scale-[0.98]"
              >
                Install App
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIosSheetOpen(true)}
                className="rounded-lg border border-white/[0.08] bg-[#18181B] px-3 py-1.5 text-[12px] font-medium text-[#FAFAFA] transition-transform duration-150 active:scale-[0.98]"
              >
                Add to Home Screen
              </button>
            )}
            <button
              type="button"
              onClick={handleDismissVault}
              aria-label="Dismiss install prompt"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#71717A] hover:text-[#FAFAFA]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        {iosBottomSheet}
      </>
    );
  }

  // Profile variant: always visible when not installed (with WhatsApp/in-app/Firefox fallback)
  return (
    <section className="space-y-2.5">
      <p className="text-[12px] font-medium uppercase tracking-wider text-[#71717A]">
        App Install
      </p>

      <div className="rounded-2xl border border-white/[0.08] bg-[#121215] p-4">
        {snapshot.hasNativePrompt ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-[#FAFAFA]">
                Add DigiBag to Home Screen
              </p>
              <p className="mt-0.5 text-[12px] text-[#A1A1AA]">
                Launches full-screen like a native app.
              </p>
            </div>
            <button
              type="button"
              disabled={installing}
              onClick={handleNativeInstall}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 text-[13px] font-semibold text-[#09090B] transition-transform duration-150 active:scale-[0.98]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          </div>
        ) : snapshot.isIosSafari ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-[#FAFAFA]">
                Add DigiBag to Home Screen
              </p>
              <p className="mt-0.5 text-[12px] text-[#A1A1AA]">
                Opens full-screen without Safari bars.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIosSheetOpen(true)}
              className="shrink-0 rounded-xl border border-white/[0.08] bg-[#18181B] px-3.5 py-2 text-[13px] font-medium text-[#FAFAFA] transition-transform duration-150 active:scale-[0.98]"
            >
              Add to Home Screen
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <Smartphone className="h-4 w-4 shrink-0 text-[#71717A]" />
            <p className="text-[13px] text-[#A1A1AA]">
              Open in Chrome or Safari → Add to Home Screen
            </p>
          </div>
        )}
      </div>

      {iosBottomSheet}
    </section>
  );
}
