import { BottomNav } from "@/components/nav/BottomNav";

export default function LearnLoading() {
  return (
    <div className="flex flex-1 flex-col">
      <main className="flex flex-1 flex-col px-5 pb-28 pt-[calc(1.75rem+env(safe-area-inset-top))]">
        <div className="space-y-2">
          <div className="h-7 w-40 rounded-lg bg-[#121215]" />
          <div className="h-4 w-64 rounded bg-[#121215]" />
        </div>
        <div className="mt-6 space-y-3">
          <div className="h-24 rounded-2xl border border-white/[0.08] bg-[#121215]" />
          <div className="h-24 rounded-2xl border border-white/[0.08] bg-[#121215]" />
          <div className="h-24 rounded-2xl border border-white/[0.08] bg-[#121215]" />
        </div>
      </main>
      <BottomNav active="learn" />
    </div>
  );
}
