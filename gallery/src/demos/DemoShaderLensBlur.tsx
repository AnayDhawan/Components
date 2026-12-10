import { ShaderLensBlur } from "@/components/ui/shader-lens-blur";

export function DemoShaderLensBlur() {
  return (
    <div className="absolute inset-0 flex items-center justify-center overflow-hidden [&>div]:!h-full [&>div]:!w-full">
      <ShaderLensBlur />
    </div>
  );
}
