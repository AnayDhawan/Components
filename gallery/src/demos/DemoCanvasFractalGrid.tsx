import { CanvasFractalGrid } from "@/components/ui/canvas-fractal-grid";

export function DemoCanvasFractalGrid() {
  return (
    <div className="relative h-72 w-full overflow-hidden rounded-2xl bg-neutral-950">
      <CanvasFractalGrid dotColor="rgba(129, 140, 248, 1)" glowColor="rgba(129, 140, 248, 1)" enableGradient />
    </div>
  );
}
