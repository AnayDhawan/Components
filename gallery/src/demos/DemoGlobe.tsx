import { Globe } from "@/components/ui/globe";

export function DemoGlobe() {
  return (
    <div className="relative h-72 w-full overflow-hidden rounded-2xl bg-neutral-950">
      <Globe className="top-6" />
      <p className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-xs text-neutral-400">drag to spin</p>
    </div>
  );
}
