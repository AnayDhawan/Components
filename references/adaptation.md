# Adaptation Rules (shared)

**This file is the adaptation ruleset.** It applies uniformly to EVERY component sourced via this skill; there is no per-entry adaptation field in `components.json` and entries are not expected to restate any of this. An entry says *what* to fetch (`ref`, `deps`, `license`); this file says what to do with it once fetched. **A sourced component is never pasted raw.**

## Checklist (every showpiece, every time)

None of the source libraries ship these by default - spot-checking Aceternity, Magic UI, ReactBits, and KokonutUI entries found none of them handle it upstream. Adaptation is where it gets added, not upstream, so treat it as a required step, not an implied one:

- [ ] **`prefers-reduced-motion` is honored** - wrap scroll/loop/parallax motion in a `useReducedMotion()` check (framer-motion) or a `motion-reduce:` Tailwind variant. See § 5b below.
- [ ] Brand tokens replace hardcoded demo colors (§ 1).
- [ ] Dark mode works, no light-only hardcoded colors (§ 2).
- [ ] Responsive down to mobile, collapses/scrolls sanely (§ 3).
- [ ] Existing accessibility (focus traps, aria, labels) from the source is kept, not stripped (§ 4).

## 1. Brand tokens (do this first)

Source libraries ship neutral defaults (shadcn = zinc/neutral, Tremor = its own palette). Map them to the project's tokens.

- Find the project's token source: `tailwind.config` theme.extend.colors, or CSS variables in `globals.css` (`--primary`, `--background`, `--foreground`, `--muted`, `--accent`, `--destructive`).
- Replace hardcoded source colors with the project tokens. Never leave `bg-zinc-900` / `text-black/50` literals from a demo.
- Primary action → `--primary`. Surfaces → `--card` / `--background`. Secondary text → `--muted-foreground`. Errors → `--destructive`.
- If the project has no token system yet, set up shadcn CSS variables first (`npx shadcn@latest init`) so every component shares one source of truth.

## 2. Dark mode

- shadcn: works via CSS variables + `.dark` class. Confirm `darkMode: "class"` in tailwind.config and a theme toggle exists.
- Tremor: needs its dark classes; verify Tremor content paths are in tailwind.config.
- Never hardcode light-only colors (e.g. raw `#fff`, `bg-white`). Use tokens so both modes follow.

## 3. Responsive

- Mobile-first. Default = stacked/single-column; add `sm:` / `md:` / `lg:` to expand.
- Grids (pricing, features): collapse to 1 column < `md`. Keep CTAs reachable without long scroll on mobile.
- Tables: horizontal scroll with an edge-shadow affordance, or collapse rows to cards < `md`.
- Navbars: full menu ≥ `md`, mobile sheet/drawer < `md`.

## 4. Accessibility (keep what the source gives)

- Radix primitives (dialog, tabs, navigation-menu) ship focus traps, esc-to-close, arrow-key nav, aria wiring. Do NOT strip these.
- Every input has a label + `aria-describedby` for errors.
- Interactive targets ≥ 44px on touch. Visible focus ring (tie to `--ring`).
- Respect `prefers-reduced-motion` for any animated source (Aceternity, motion backgrounds).

## 5. Dependencies (check before adding)

- shadcn core: `cn()` util, `class-variance-authority`, `lucide-react`, Radix per-component, often `tailwindcss-animate`.
- Forms: `react-hook-form`, `zod`, `@hookform/resolvers`.
- data-table: `@tanstack/react-table`.
- Tremor: `@tremor/react` + Tailwind preset/content paths.
- Aceternity: `framer-motion` (heavy) - only when motion is justified.

## 5b. Motion (showpiece components)

Live-fetched showpiece components ship heavy animation. Adapt it.

**The rule: every adapted showpiece is wrapped in, or gated on, `prefers-reduced-motion`.** A viewer who asked their OS for less motion gets the settled, static end state: the text already revealed, the card flat, the background still. They never get a half-played animation or an empty box. `components-skill verify` fails a file with no guard (its `motion` check).

CSS and Tailwind animation: put the motion behind `motion-safe:`, or cancel it with `motion-reduce:`.

```tsx
// Loops and entrances: only animate when the viewer has not opted out.
<div className="motion-safe:animate-marquee flex gap-4">{items}</div>

// Or keep the class and switch it off, plus any transition that moves things.
<div className="animate-shimmer-slide motion-reduce:animate-none motion-reduce:transition-none" />

// Hover lifts and tilts: same idea for transforms.
<div className="transition-transform hover:-translate-y-1 motion-reduce:hover:translate-y-0" />
```

JS-driven motion (motion/framer-motion, canvas, WebGL, timers): read the preference and render the end state.

```tsx
import { motion, useReducedMotion } from "motion/react"; // or "framer-motion", matching the fetched code

export function Reveal({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  if (reduce) return <div>{children}</div>; // settled state, no animation
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
      {children}
    </motion.div>
  );
}
```

For a canvas or WebGL loop, check `window.matchMedia("(prefers-reduced-motion: reduce)").matches` before starting `requestAnimationFrame`, and draw one frame instead. For a whole subtree of motion components, `<MotionConfig reducedMotion="user">` does it once.

- **Always honor `prefers-reduced-motion`** - gate or disable scroll/loop/parallax motion for users who opt out. Wrap with a `useReducedMotion()` check (framer-motion) or a `motion-reduce:` Tailwind variant.
- **Tune to brand, don't ship the demo** - demo timings/colors/copy are placeholders. Re-time to feel calm, recolor to tokens.
- **One showpiece per view** - don't stack laptop-scroll + beams + globe + meteors on one screen; it reads as noise and tanks performance.
- **Imports:** match what the fetched code uses (`framer-motion` vs `motion/react`). Install the exact dep.
- **Perf:** WebGL (globe), canvas particles, and heavy parallax are expensive - lazy-load / only mount when in view; check mobile FPS.

## 6. Handoff

Once the adapted base is placed, defer visual distinctiveness / motion / polish to the **`impeccable`** or **`frontend-design`** skill. This skill's job ends at "proven base, on-brand, accessible, responsive."
