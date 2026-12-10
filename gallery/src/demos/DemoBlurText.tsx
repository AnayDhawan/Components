import BlurText from "@/components/BlurText";
import { useReplay } from "@/gallery/state";

export function DemoBlurText() {
  // One-shot entrance effect: re-keyed every few seconds so the card keeps
  // showing what the effect does instead of the settled sentence.
  const replay = useReplay(4500);
  return (
    <BlurText
      key={replay}
      text="Words blur into focus, one at a time."
      delay={120}
      animateBy="words"
      direction="top"
      className="max-w-sm text-center text-2xl font-medium text-white"
    />
  );
}
