import SplashCursor from "@/components/SplashCursor";

export function DemoSplashCursor() {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <SplashCursor contained intro />
      <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-neutral-400">
        move your cursor here
      </p>
    </div>
  );
}
