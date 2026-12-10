import { BottomNav } from "@/components/nav/BottomNav";

export default function VaultLoading() {
  return (
    <div className="flex flex-1 flex-col">
      <main className="flex flex-1 flex-col px-5 pb-28 pt-[calc(1.75rem+env(safe-area-inset-top))]">
        <div className="flex items-start justify-between">
          <div className="space-y-2">
            <div className="h-3 w-20 rounded bg-[#18181B]" />
            <div className="h-9 w-28 rounded-lg bg-[#121215]" />
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <div className="h-6 w-20 rounded-full bg-[#121215]" />
            <div className="h-6 w-28 rounded-full bg-[#121215]" />
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <div className="h-44 rounded-2xl border border-white/[0.08] bg-[#121215]" />
          <div className="h-44 rounded-2xl border border-white/[0.08] bg-[#121215]" />
        </div>
      </main>
      <BottomNav active="vault" />
    </div>
  );
}
