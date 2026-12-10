"use client";

import { useEffect } from "react";
import { initInstallListeners } from "@/lib/client/install-store";

export function InstallPromptListener() {
  useEffect(() => {
    initInstallListeners();
  }, []);

  return null;
}
