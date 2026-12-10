export function DemoCobeGlobeInteractive() {
  // Page-fetch entry (no registry ref), so it cannot be fetched live at build
  // time. The dot field drifts under a fixed spherical mask, which reads as a
  // slowly turning globe; the stage's pause rule stops it like any CSS animation.
  return (
    <div className="flex h-56 w-full items-center justify-center">
      <div className="relative h-44 w-44 animate-[globe-drift_9s_linear_infinite] rounded-full [background-image:radial-gradient(circle,rgba(94,234,212,0.85)_1px,transparent_1.5px)] [background-size:15px_15px] [mask-image:radial-gradient(circle_at_35%_30%,#000_50%,transparent_78%)] shadow-[0_0_60px_rgba(45,212,191,0.25)] motion-reduce:animate-none" />
    </div>
  );
}
