import {
  TextureCard,
  TextureCardContent,
  TextureCardDescription,
  TextureCardFooter,
  TextureCardHeader,
  TextureCardTitle,
  TextureSeparator,
} from "@/components/ui/texture-card";

export function DemoTextureCard() {
  return (
    <div className="dark w-72">
      <TextureCard>
        <TextureCardHeader className="px-6 pt-5">
          <TextureCardTitle>Tactile card</TextureCardTitle>
          <TextureCardDescription>Nested borders and a soft gradient give it depth.</TextureCardDescription>
        </TextureCardHeader>
        <TextureSeparator />
        <TextureCardContent className="px-6 py-4">
          <div className="h-16 w-full rounded-lg bg-gradient-to-br from-neutral-700 to-neutral-800" />
        </TextureCardContent>
        <TextureSeparator />
        <TextureCardFooter className="px-6 py-3 text-xs text-neutral-400">cult-ui / texture-card</TextureCardFooter>
      </TextureCard>
    </div>
  );
}
