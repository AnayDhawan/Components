import SplashCursor from "@/components/SplashCursor";

export function DemoSplashCursor() {
  return (
    <div className="relative h-72 w-full overflow-hidden rounded-2xl bg-neutral-950">
      <SplashCursor contained intro />
      <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-neutral-400">
        move your cursor here
      </p>
    </div>
  );
}
