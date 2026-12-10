import Aurora from "@/components/Aurora";
import { usePaused } from "@/gallery/state";

export function DemoAurora() {
  return (
    <div className="relative h-72 w-full overflow-hidden rounded-2xl bg-neutral-950">
      <Aurora colorStops={["#34d399", "#818cf8", "#e879f9"]} amplitude={1.1} blend={0.6} paused={usePaused()} />
    </div>
  );
}
