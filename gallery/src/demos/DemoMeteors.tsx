import { Meteors } from "@/components/ui/meteors";

export function DemoMeteors() {
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
      <Meteors number={30} />
      <p className="relative z-10 text-sm text-neutral-300">Meteor shower background</p>
    </div>
  );
}