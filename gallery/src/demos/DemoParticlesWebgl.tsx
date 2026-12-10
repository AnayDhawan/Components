import Particles from "@/components/Particles";
import { usePaused } from "@/gallery/state";

export function DemoParticlesWebgl() {
  return (
    <div className="relative h-72 w-full overflow-hidden rounded-2xl bg-neutral-950">
      <Particles
        particleColors={["#ffffff", "#a5b4fc", "#67e8f9"]}
        particleCount={220}
        particleSpread={10}
        speed={0.12}
        particleBaseSize={90}
        moveParticlesOnHover
        alphaParticles
        paused={usePaused()}
      />
    </div>
  );
}
