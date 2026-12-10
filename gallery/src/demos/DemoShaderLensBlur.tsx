import { ShaderLensBlur } from "@/components/ui/shader-lens-blur";

export function DemoShaderLensBlur() {
  return (
    <div className="relative flex h-72 w-full items-center justify-center overflow-hidden rounded-2xl bg-black [&>div]:!h-full [&>div]:!w-full">
      <ShaderLensBlur />
    </div>
  );
}
