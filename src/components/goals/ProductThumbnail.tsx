"use client";

import { useState } from "react";
import { Package } from "lucide-react";

interface ProductThumbnailProps {
  imageUrl: string | null;
  alt: string;
  sizeClass?: string;
  muted?: boolean;
}

export function ProductThumbnail({
  imageUrl,
  alt,
  sizeClass = "h-12 w-12",
  muted = false,
}: ProductThumbnailProps) {
  const [errored, setErrored] = useState(false);

  const isHttps =
    typeof imageUrl === "string" && imageUrl.startsWith("https://");

  if (!isHttps || errored) {
    return (
      <div
        className={`${sizeClass} flex shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#18181B] text-[#71717A]`}
      >
        <Package className="h-5 w-5" />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} relative shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-[#18181B]`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={`h-full w-full object-cover ${
          muted ? "grayscale opacity-60" : ""
        }`}
      />
    </div>
  );
}
