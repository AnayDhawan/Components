import { Spotlight } from "@/components/ui/spotlight";
import { useReplay } from "@/gallery/state";

export function DemoSpotlight() {
  // The sweep plays once per mount, so it is re-keyed to replay.
  const replay = useReplay(5000);
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
      <Spotlight key={replay} className="-top-40 left-0 md:left-60 md:-top-20" fill="white" />
      <p className="relative z-10 text-lg font-medium text-neutral-100">
        Radial spotlight reveal
      </p>
    </div>
  );
}
