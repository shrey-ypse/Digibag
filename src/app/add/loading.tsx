import { BottomNav } from "@/components/nav/BottomNav";

export default function AddLoading() {
  return (
    <div className="flex flex-1 flex-col">
      <main className="flex flex-1 flex-col px-5 pb-28 pt-7">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-lg bg-[#121215]" />
          <div className="h-4 w-64 rounded bg-[#121215]" />
        </div>
        <div className="mt-5 h-[52px] rounded-xl border border-white/[0.08] bg-[#18181B]" />
      </main>
      <BottomNav active="add" />
    </div>
  );
}
