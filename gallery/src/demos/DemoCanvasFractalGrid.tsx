import { CanvasFractalGrid } from "@/components/ui/canvas-fractal-grid";

export function DemoCanvasFractalGrid() {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <CanvasFractalGrid dotColor="rgba(129, 140, 248, 1)" glowColor="rgba(129, 140, 248, 1)" enableGradient />
    </div>
  );
}
