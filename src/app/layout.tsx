import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import { InstallPromptListener } from "@/components/pwa/InstallPromptListener";
import "./globals.css";

export const metadata: Metadata = {
  title: "DigiBag — Anti-Debt Desire Vault",
  description:
    "Save ₹50 a day for what you actually want. Zero debt. Zero gold GST.",
  applicationName: "DigiBag",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "DigiBag",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#09090B",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-dvh bg-[#09090B] text-[#FAFAFA] antialiased selection:bg-[#10B981]/30 selection:text-[#FAFAFA]">
        <InstallPromptListener />
        <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-[#09090B] sm:border-x sm:border-white/[0.08]">
          {children}
        </div>
      </body>
    </html>
  );
}
