import Aurora from "@/components/Aurora";
import { usePaused } from "@/gallery/state";

export function DemoAurora() {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <Aurora colorStops={["#34d399", "#818cf8", "#e879f9"]} amplitude={1.1} blend={0.6} paused={usePaused()} />
    </div>
  );
}
