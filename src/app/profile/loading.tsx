import { BottomNav } from "@/components/nav/BottomNav";

export default function ProfileLoading() {
  return (
    <div className="flex flex-1 flex-col">
      <main className="flex flex-1 flex-col px-5 pb-28 pt-[calc(1.75rem+env(safe-area-inset-top))]">
        <div className="space-y-2">
          <div className="h-7 w-24 rounded-lg bg-[#121215]" />
          <div className="h-4 w-48 rounded bg-[#121215]" />
        </div>
        <div className="mt-6 h-40 rounded-2xl border border-white/[0.08] bg-[#121215]" />
        <div className="mt-5 space-y-2.5">
          <div className="h-14 rounded-xl border border-white/[0.08] bg-[#121215]" />
          <div className="h-14 rounded-xl border border-white/[0.08] bg-[#121215]" />
        </div>
      </main>
      <BottomNav active="profile" />
    </div>
  );
}
