import Hyperspeed from "@/components/Hyperspeed";

export function DemoHyperspeed() {
  return (
    <div className="relative h-72 w-full overflow-hidden rounded-2xl bg-black">
      <Hyperspeed />
      <p className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-xs text-neutral-400">hold to accelerate</p>
    </div>
  );
}
