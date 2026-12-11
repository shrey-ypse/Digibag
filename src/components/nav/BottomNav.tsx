"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, PlusCircle, User, Vault } from "lucide-react";

type TabKey = "vault" | "add" | "learn" | "profile";

interface BottomNavProps {
  active: TabKey;
}

const NAV_ITEMS: readonly {
  key: TabKey;
  label: string;
  href: string;
  Icon: typeof Vault;
}[] = [
  { key: "vault", label: "Vault", href: "/vault", Icon: Vault },
  { key: "add", label: "Add", href: "/add", Icon: PlusCircle },
  { key: "learn", label: "Learn", href: "/learn", Icon: BookOpen },
  { key: "profile", label: "Profile", href: "/profile", Icon: User },
];

export function BottomNav({ active }: BottomNavProps) {
  const pathname = usePathname();
  const [optimisticTab, setOptimisticTab] = useState<TabKey | null>(null);

  useEffect(() => {
    setOptimisticTab(null);
  }, [pathname]);

  const currentTab = optimisticTab ?? active;

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-1/2 z-40 w-full max-w-[430px] -translate-x-1/2 border-t border-white/[0.08] bg-[#09090B]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid h-16 grid-cols-4 items-center">
        {NAV_ITEMS.map(({ key, label, href, Icon }) => {
          const isActive = currentTab === key;
          return (
            <Link
              key={key}
              href={href}
              prefetch={true}
              onPointerDown={() => setOptimisticTab(key)}
              onClick={() => setOptimisticTab(key)}
              aria-current={isActive ? "page" : undefined}
              className={`flex h-full flex-col items-center justify-center gap-1 transition-colors duration-100 active:scale-[0.96] ${
                isActive
                  ? "text-[#FAFAFA]"
                  : "text-[#71717A] hover:text-[#A1A1AA]"
              }`}
            >
              <Icon className="h-[19px] w-[19px] stroke-[1.75]" />
              <span className="text-[11px] font-medium leading-none">
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
