"use client";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export const INSTALL_DISMISSED_KEY = "digibag_install_dismissed";

export interface InstallSnapshot {
  mounted: boolean;
  isStandalone: boolean;
  isIosSafari: boolean;
  hasNativePrompt: boolean;
}

let initialized = false;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function checkIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    nav.standalone === true
  );
}

export function checkIsIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  // Exclude Chrome/Firefox/Edge on iOS when identifiable; Safari & iOS WebKit include Safari without CriOS/FxiOS/EdgiOS
  const isAltIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return !isAltIosBrowser;
}

export function initInstallListeners(): void {
  if (typeof window === "undefined" || initialized) return;
  initialized = true;

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notify();
  });
}

export function subscribeInstallState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInstallSnapshot(): InstallSnapshot {
  if (typeof window === "undefined") {
    return {
      mounted: false,
      isStandalone: false,
      isIosSafari: false,
      hasNativePrompt: false,
    };
  }

  return {
    mounted: true,
    isStandalone: checkIsStandalone(),
    isIosSafari: checkIsIosSafari(),
    hasNativePrompt: Boolean(deferredPrompt),
  };
}

export async function triggerNativeInstallPrompt(): Promise<
  "accepted" | "dismissed" | "unavailable"
> {
  if (!deferredPrompt) return "unavailable";
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notify();

  await promptEvent.prompt();
  const choice = await promptEvent.userChoice;
  return choice.outcome;
}
