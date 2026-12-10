import { BackgroundBeams } from "@/components/ui/background-beams";

export function DemoBackgroundBeams() {
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
      <BackgroundBeams />
      <p className="relative z-10 text-sm text-neutral-300">Animated SVG light beams</p>
    </div>
  );
}