import { MotionGlobalConfig } from "motion/react";
import { Suspense, useEffect, useMemo, type ComponentType, type PointerEvent, type ReactNode } from "react";

import showpieces from "./showpieces.json";
import layouts from "./layouts.json";
import { HEAVY_DEMOS, LIVE_DEMOS, STATIC_PREVIEWS, STILLS } from "./demos/index";
import { searchEntries } from "./gallery/search";
import {
  EMPTY_FILTERS,
  MotionPausedContext,
  showpieceHash,
  useFilters,
  useHashTarget,
  useMotionPaused,
  usePaused,
  useTheme,
  type Filters,
  type Tab,
} from "./gallery/state";
import { BackgroundBeams } from "@/components/ui/background-beams";
import { ArrowIcon, Badge, Chip, CopyIcon, NearView, PauseIcon, PlayIcon, copyText, useToast } from "./gallery/ui";

type Verification = {
  status: string;
  checkedAt: string | null;
  lastOkAt: string | null;
  pin: string | null;
};

type Entry = {
  name: string;
  library: string;
  effect: string;
  aliases: string[];
  license: string;
  deps: string[];
  ref: string;
  frameworks: string[];
  available: boolean;
  preview?: "static" | null;
  reason?: string;
  verified?: Verification | null;
};

type LayoutEntry = {
  name: string;
  kind: "web" | "video";
  description: string;
  composedFrom: string[];
  preview: string | null;
  sections?: string[];
  source?: string;
  beats?: string[];
};

const REPO = "https://github.com/AnayDhawan/Components";
const FRAMEWORKS = ["react", "vue", "svelte"];

// health-check.py runs weekly and on every deploy. A pass older than this
// means nothing has confirmed the ref still resolves for over four of those
// weeks, which is worth seeing on the card (#84).
const STALE_DAYS = 30;
const DAY_MS = 86_400_000;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" });

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric" });

function verificationOf(v: Verification | null | undefined, now: number) {
  if (!v) return { label: "no health check in this build", short: "unchecked", stale: false };
  if (!v.lastOkAt) {
    return {
      label: `not verified: ${v.status}${v.checkedAt ? ` on ${formatDate(v.checkedAt)}` : ""}`,
      short: `not verified: ${v.status}`,
      stale: true,
    };
  }
  const days = Math.floor((now - Date.parse(v.lastOkAt)) / DAY_MS);
  const stale = days > STALE_DAYS;
  const pinned = v.pin === "match" ? ", matches its pinned receipt" : "";
  return {
    label: `verified ${formatDate(v.lastOkAt)}${stale ? `, ${days} days ago` : pinned}`,
    short: `verified ${shortDate(v.lastOkAt)}${stale ? `, ${days}d ago` : v.pin === "match" ? " · pinned" : ""}`,
    stale,
  };
}

function matchesFacets(e: Entry, f: Filters) {
  return (!f.libraries.length || f.libraries.includes(e.library)) && (!f.framework || e.frameworks.includes(f.framework));
}

/**
 * A WebGL/canvas demo: code-split, mounted only near the viewport, and swapped
 * for its hand-authored still while paused, since these run their own
 * animation loops that no CSS rule or motion setting can stop (#104).
 */
function HeavyDemo({ Live, still, paused }: { Live: ComponentType; still: ReactNode; paused: boolean }) {
  if (paused) return <div className="w-full">{still}</div>;
  return (
    <NearView fallback={still}>
      <Suspense fallback={still}>
        <Live />
      </Suspense>
    </NearView>
  );
}

/** Cards that get two columns in the bento grid: wide, ambient effects read better wide. */
const WIDE = new Set(["aurora", "hyperspeed", "marquee", "splash-cursor", "canvas-fractal-grid"]);

const pad = (n: number) => String(n).padStart(2, "0");

/** "Aceternity License (free to use, ...)" -> "Aceternity License"; the full text stays in a tooltip. */
const shortLicense = (l: string) => l.split(" (")[0].split(":")[0];

/** Split a registry command into its quiet prefix and the URL that matters. */
function splitRef(ref: string) {
  const m = /^(npx \S+ add) "?([^"]+)"?$/.exec(ref);
  return m ? { prefix: m[1], target: m[2].replace(/^https:\/\//, "") } : { prefix: "", target: ref };
}

/** Write the pointer position into --mx / --my for the .spot edge glow. */
function trackPointer(e: PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
}

function Card({
  entry,
  index,
  highlighted,
  onCopy,
}: {
  entry: Entry;
  index: number;
  highlighted: boolean;
  onCopy: (e: Entry) => void;
}) {
  const LiveDemo = LIVE_DEMOS[entry.name];
  const StaticPreview = STATIC_PREVIEWS[entry.name] ?? STILLS[entry.name];
  const Still = STILLS[entry.name];
  const paused = usePaused();
  const v = verificationOf(entry.verified, Date.now());
  const titleId = `${entry.name}-title`;
  const { prefix, target } = splitRef(entry.ref);
  const ports = entry.frameworks.filter((f) => f !== "react");

  return (
    <article
      aria-labelledby={titleId}
      onPointerMove={trackPointer}
      className={`spot flex h-full flex-col rounded-[20px] border bg-panel p-2 transition-[border-color,box-shadow] duration-300 ${
        v.stale ? "border-warn/50" : "border-line hover:border-ink-3/40"
      } ${highlighted ? "shadow-[0_0_0_2px_var(--g-accent)]" : ""}`}
    >
      <div
        role="group"
        aria-label={`Preview of ${entry.name}`}
        className="preview-stage relative flex min-h-[19rem] items-center justify-center overflow-hidden rounded-[14px] px-5 py-10"
      >
        <span className="pointer-events-none absolute left-3.5 top-3 z-10 font-mono text-[10.5px] tracking-tight text-neutral-500">
          {pad(index + 1)}
        </span>
        {entry.available && LiveDemo ? (
          HEAVY_DEMOS.has(entry.name) ? (
            <HeavyDemo Live={LiveDemo} still={Still ? <Still /> : null} paused={paused} />
          ) : (
            <LiveDemo />
          )
        ) : StaticPreview ? (
          <div className="relative w-full">
            <StaticPreview />
            <Badge tone="stage" className="absolute right-0 top-0">
              hand-authored preview
            </Badge>
          </div>
        ) : (
          <div className="max-w-sm text-center">
            <p className="text-sm font-medium text-neutral-200">Upstream temporarily unavailable</p>
            <p className="mt-2 text-xs leading-relaxed text-neutral-400">{entry.reason}</p>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 px-3 pb-2 pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={titleId} className="min-w-0 truncate font-mono text-[15px] font-medium tracking-tight text-ink">
            <a href={showpieceHash(entry.name)} className="hover:text-accent" title="Link to this entry">
              {entry.name}
            </a>
          </h2>
          <span className="shrink-0 font-mono text-[11px] text-ink-3">{entry.library}</span>
        </div>

        <p className="text-pretty text-sm leading-relaxed text-ink-2">{entry.effect}</p>

        {entry.aliases.length > 0 && (
          <p className="truncate text-xs text-ink-3" title={entry.aliases.join(", ")}>
            <span className="sr-only">Also matches: </span>
            <span aria-hidden="true">≈ </span>
            {entry.aliases.slice(0, 3).join(" · ")}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-ink-3">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                v.stale ? "bg-warn" : entry.verified?.lastOkAt ? "bg-accent" : "bg-ink-3"
              }`}
            />
            <span className={v.stale ? "text-warn" : ""} title={v.label}>
              {v.short}
            </span>
          </span>
          <span title={entry.license}>{shortLicense(entry.license)}</span>
          {entry.deps.length > 0 && <span>+ {entry.deps.join(", ")}</span>}
          {ports.length > 0 && <span>also {ports.join(", ")}</span>}
        </div>
        <button
          type="button"
          onClick={() => onCopy(entry)}
          title={entry.ref}
          aria-label={`Copy the install command for ${entry.name}: ${entry.ref}`}
          className="group/cmd mt-auto flex w-full items-center gap-2 rounded-lg border border-line bg-raised/60 px-3 py-2 text-left font-mono text-[11.5px] transition-colors duration-200 hover:border-ink-3/50 hover:bg-raised active:scale-[0.99]"
        >
          <span className="text-accent" aria-hidden="true">
            $
          </span>
          <span className="min-w-0 flex-1 truncate">
            {prefix && <span className="text-ink-3">{prefix} </span>}
            <span className="text-ink-2 group-hover/cmd:text-ink">{target}</span>
          </span>
          <span className="shrink-0 text-ink-3 group-hover/cmd:text-ink">
            <CopyIcon />
          </span>
        </button>

      </div>
    </article>
  );
}

function LayoutRow({ layout, index }: { layout: LayoutEntry; index: number }) {
  return (
    <article
      id={`layout-${layout.name}`}
      aria-labelledby={`layout-${layout.name}-title`}
      className="grid grid-cols-[2.25rem_1fr] gap-x-3 border-t border-line py-6"
    >
      <span className="pt-0.5 font-mono text-[11px] text-accent">{pad(index + 1)}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id={`layout-${layout.name}-title`} className="font-mono text-[15px] font-medium tracking-tight text-ink">
            {layout.name}
          </h2>
          <span className="font-mono text-[11px] text-ink-3">
            {layout.kind === "web" ? "web section" : "video pattern"}
            {layout.sections?.length ? ` · ${layout.sections.join(", ")}` : ""}
          </span>
        </div>
        <p className="mt-2 max-w-[68ch] text-pretty text-sm leading-relaxed text-ink-2">{layout.description}</p>

        {layout.kind === "video" && layout.beats && (
          <ol className="mt-3 flex flex-wrap gap-1.5 font-mono text-[11px] text-ink-2">
            {layout.beats.map((b, i) => (
              <li key={`${b}-${i}`} className="rounded-md bg-raised px-1.5 py-0.5">
                {i + 1}. {b}
              </li>
            ))}
          </ol>
        )}

        <ul className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Composed from">
          <li className="mr-1 font-mono text-[11px] text-ink-3">uses</li>
          {layout.composedFrom.map((name) => (
            <li key={name}>
              {layout.kind === "web" ? (
                <a
                  href={showpieceHash(name)}
                  className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[11px] text-ink-2 transition-colors hover:border-accent/60 hover:text-ink"
                >
                  {name}
                </a>
              ) : (
                <span className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[11px] text-ink-2">{name}</span>
              )}
            </li>
          ))}
        </ul>
        {layout.kind === "video" && layout.source && (
          <p className="mt-2 font-mono text-[10.5px] text-ink-3">reference pattern, not a live demo · {layout.source}</p>
        )}
      </div>
    </article>
  );
}

const INSTALL = "npx components-skill@latest add";

export default function App() {
  const entries = showpieces.entries as Entry[];
  const counts = showpieces.counts;
  const layoutEntries = layouts as LayoutEntry[];
  const [filters, setFilters] = useFilters();
  const [theme, setTheme] = useTheme();
  const [paused, setPaused, osReduce] = useMotionPaused();
  const target = useHashTarget();
  const toast = useToast();

  // motion-driven previews read this when an animation starts, which is why
  // the grid below remounts when it flips: an infinite animation already
  // running (background-beams) would otherwise ignore it. Set during render
  // so it is in place before any child effect starts an animation.
  MotionGlobalConfig.skipAnimations = paused;

  const libraries = useMemo(() => [...new Set(entries.map((e) => e.library))].sort(), [entries]);
  const numberOf = useMemo(() => new Map(entries.map((e, i) => [e.name, i])), [entries]);
  const lastVerified = useMemo(() => {
    const dates = entries.map((e) => e.verified?.lastOkAt).filter((d): d is string => Boolean(d));
    return dates.length ? formatDate(dates.sort()[dates.length - 1]) : null;
  }, [entries]);
  const shown = useMemo(
    () => searchEntries(entries.filter((e) => matchesFacets(e, filters)), filters.q),
    [entries, filters],
  );
  const filtered = filters.q.trim() !== "" || filters.libraries.length > 0 || filters.framework !== null;

  // #72: a #showpiece-<id> link opens the showpieces tab, clears any filter
  // that would hide that entry, scrolls it into view, and focuses it. The
  // highlight stays as long as the hash names it.
  useEffect(() => {
    if (!target || !entries.some((e) => e.name === target)) return;
    setFilters((f) => {
      const entry = entries.find((e) => e.name === target)!;
      const visible = matchesFacets(entry, f) && searchEntries([entry], f.q).length > 0;
      return { ...(visible ? f : EMPTY_FILTERS), tab: "showpieces" };
    });
  }, [target, entries, setFilters]);

  useEffect(() => {
    if (!target || filters.tab !== "showpieces") return;
    const el = document.getElementById(`showpiece-${target}`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: paused ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
    // Re-run only when the target changes or it first becomes visible.
  }, [target, filters.tab, shown.some((e) => e.name === target)]);

  // "/" focuses search, the way most catalog sites do.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t?.closest("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      setFilters((f) => ({ ...f, tab: "showpieces" }));
      requestAnimationFrame(() => document.getElementById("gallery-search")?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setFilters]);

  const setTab = (tab: Tab) => setFilters((f) => ({ ...f, tab }));
  const toggleLibrary = (lib: string) =>
    setFilters((f) => ({
      ...f,
      libraries: f.libraries.includes(lib) ? f.libraries.filter((l) => l !== lib) : [...f.libraries, lib],
    }));
  const toggleFramework = (fw: string) => setFilters((f) => ({ ...f, framework: f.framework === fw ? null : fw }));

  const copy = async (text: string) => {
    const ok = await copyText(text);
    toast.show(ok ? `Copied  ${text}` : "Copy failed. Select the command and copy it by hand.");
  };

  const tabClass = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors duration-200 ${
      active ? "bg-ink text-page" : "text-ink-2 hover:text-ink"
    }`;
  const toolClass =
    "inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 font-mono text-[11.5px] text-ink-2 transition-colors duration-200 hover:border-ink-3 hover:text-ink active:scale-[0.97]";

  return (
    <div className="min-h-[100dvh] bg-page text-ink">
      <a
        href="#gallery"
        className="sr-only rounded-lg bg-cta px-4 py-2 text-cta-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50"
      >
        Skip to the gallery
      </a>

      <header className="relative isolate overflow-hidden border-b border-line">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(85%_90%_at_75%_20%,#000_40%,transparent_85%)] [&_svg]:opacity-100 [&_svg_path]:[stroke-width:1.1]"
        >
          {entries.some((e) => e.name === "background-beams" && e.available) && <BackgroundBeams />}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-40 -top-40 -z-10 h-[34rem] w-[34rem] rounded-full bg-accent/[0.07] blur-3xl"
        />

        <div className="mx-auto max-w-[1280px] px-4 pb-16 pt-6 sm:px-8 sm:pb-24">
          <nav className="flex items-center justify-between gap-4 font-mono text-[12px]" aria-label="Site">
            <span className="inline-flex items-center gap-2 text-ink">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent" />
              components
            </span>
            <span className="flex items-center gap-5 text-ink-2">
              <a href={`${REPO}#readme`} className="hover:text-ink">
                docs
              </a>
              <a href="https://www.npmjs.com/package/components-skill" className="hover:text-ink">
                npm
              </a>
              <a href={REPO} className="inline-flex items-center gap-1 hover:text-ink">
                github <ArrowIcon />
              </a>
            </span>
          </nav>

          <div className="mt-20 max-w-[60rem] sm:mt-28">
            <p className="font-mono text-[12px] text-ink-3">a skill for AI coding agents · react + tailwind</p>
            <h1 className="mt-5 text-balance text-[clamp(2.6rem,7.2vw,6.25rem)] font-semibold leading-[0.95] tracking-[-0.045em] text-ink">
              Describe the effect.
              <br />
              <span className="font-display font-normal italic tracking-[-0.02em] text-ink-2">Get the real component.</span>
            </h1>
            <p className="mt-7 max-w-[52ch] text-pretty text-base leading-relaxed text-ink-2 sm:text-[17px]">
              Your agent matches what you describe to a curated registry, fetches the live component from Aceternity,
              Magic UI, Cult UI, ReactBits or 21st.dev, and adapts it to your brand tokens. Every card below is that real
              component, fetched when this page was built.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => copy(INSTALL)}
                aria-label={`Copy the install command: ${INSTALL}`}
                className="group inline-flex items-center gap-3 rounded-xl border border-line bg-panel/80 px-4 py-3 font-mono text-[13px] backdrop-blur transition-colors duration-200 hover:border-ink-3 active:scale-[0.99]"
              >
                <span className="text-accent" aria-hidden="true">
                  $
                </span>
                <span className="text-ink">{INSTALL}</span>
                <span className="text-ink-3 group-hover:text-ink">
                  <CopyIcon />
                </span>
              </button>
              <a
                href="#gallery"
                className="inline-flex items-center justify-center rounded-xl bg-cta px-4 py-3 text-[13px] font-medium text-cta-ink transition-opacity duration-200 hover:opacity-90 active:scale-[0.99]"
              >
                Browse the gallery
              </a>
            </div>
          </div>

          <dl className="mt-16 grid max-w-[44rem] grid-cols-2 gap-x-8 gap-y-6 border-t border-line pt-6 sm:grid-cols-4">
            {[
              [String(counts.showpieces), "showpiece effects"],
              [String(libraries.length), "source libraries"],
              [String(FRAMEWORKS.length), "frameworks"],
              [lastVerified ?? "n/a", "last verified"],
            ].map(([value, label]) => (
              <div key={label}>
                <dt className="font-mono text-[11px] text-ink-3">{label}</dt>
                <dd className="mt-1 text-xl font-medium tabular-nums tracking-tight text-ink">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </header>

      <div className="border-b border-line bg-page/80 backdrop-blur-md md:sticky md:top-0 md:z-30">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-3 px-4 py-3 sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <div role="tablist" aria-label="Gallery sections" className="flex gap-1 rounded-lg border border-line p-1">
              {(["showpieces", "layouts"] as Tab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  id={`tab-${t}`}
                  aria-selected={filters.tab === t}
                  aria-controls="gallery"
                  onClick={() => setTab(t)}
                  className={tabClass(filters.tab === t)}
                >
                  {t === "showpieces" ? `Effects ${entries.length}` : `Layouts ${layoutEntries.length}`}
                </button>
              ))}
            </div>

            {filters.tab === "showpieces" && (
              <div role="search" className="relative min-w-[12rem] flex-1">
                <label htmlFor="gallery-search" className="sr-only">
                  Search showpieces by name, alias, or effect
                </label>
                <input
                  id="gallery-search"
                  type="search"
                  value={filters.q}
                  onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
                  placeholder="Search effects: marquee, glow, text…"
                  className="w-full rounded-lg border border-line bg-panel px-3 py-2 pr-9 text-sm text-ink placeholder:text-ink-3 focus:border-accent/60 focus:outline-none"
                />
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-line px-1.5 font-mono text-[10px] text-ink-3">
                  /
                </kbd>
              </div>
            )}

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                aria-pressed={paused}
                onClick={() => setPaused(!paused)}
                className={toolClass}
                title={paused ? "Play animations" : "Pause animations"}
              >
                {paused ? <PlayIcon /> : <PauseIcon />}
                {paused ? "play" : "pause"}
              </button>
              <button
                type="button"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                aria-label={`Switch to the ${theme === "dark" ? "light" : "dark"} theme`}
                className={toolClass}
              >
                {theme === "dark" ? "light" : "dark"}
              </button>
            </div>
          </div>

          {filters.tab === "showpieces" && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <div role="group" aria-label="Filter by source library" className="flex flex-wrap items-center gap-1.5">
                {libraries.map((lib) => (
                  <Chip key={lib} pressed={filters.libraries.includes(lib)} onClick={() => toggleLibrary(lib)}>
                    {lib}
                  </Chip>
                ))}
              </div>
              <div role="group" aria-label="Filter by framework" className="flex flex-wrap items-center gap-1.5">
                {FRAMEWORKS.map((fw) => (
                  <Chip
                    key={fw}
                    pressed={filters.framework === fw}
                    onClick={() => toggleFramework(fw)}
                    label={`${fw}: ${entries.filter((e) => e.frameworks.includes(fw)).length} entries`}
                  >
                    {fw}
                  </Chip>
                ))}
              </div>
              <p aria-live="polite" className="ml-auto flex items-center gap-3 font-mono text-[11px] text-ink-3">
                <span>
                  {shown.length}/{entries.length}
                </span>
                {filtered && (
                  <button
                    type="button"
                    onClick={() => setFilters((f) => ({ ...EMPTY_FILTERS, tab: f.tab }))}
                    className="underline decoration-line underline-offset-4 hover:text-ink"
                  >
                    clear
                  </button>
                )}
              </p>
            </div>
          )}
          {paused && osReduce && (
            <p className="font-mono text-[11px] text-ink-3">
              Paused because your system asks for reduced motion. Press play to watch the effects.
            </p>
          )}
        </div>
      </div>

      <main className="mx-auto max-w-[1280px] px-4 pb-24 pt-10 sm:px-8">
        <section id="gallery" role="tabpanel" aria-labelledby={`tab-${filters.tab}`} tabIndex={-1} className="scroll-mt-32">
          {filters.tab === "showpieces" ? (
            <>
              <MotionPausedContext.Provider value={paused}>
                <div
                  key={paused ? "paused" : "playing"}
                  className="grid grid-flow-row-dense grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
                >
                  {shown.map((e) => (
                    <div
                      id={`showpiece-${e.name}`}
                      key={e.name}
                      tabIndex={-1}
                      className={`min-w-0 scroll-mt-40 rounded-[20px] focus:outline-none ${WIDE.has(e.name) ? "md:col-span-2" : ""}`}
                    >
                      <Card entry={e} index={numberOf.get(e.name) ?? 0} highlighted={target === e.name} onCopy={(x) => copy(x.ref)} />
                    </div>
                  ))}
                </div>
              </MotionPausedContext.Provider>
              {shown.length === 0 && (
                <div className="rounded-[20px] border border-dashed border-line px-6 py-16 text-center">
                  <p className="text-ink">Nothing in this gallery matches.</p>
                  <p className="mt-2 text-sm text-ink-2">
                    The gallery shows {entries.length} of the {counts.showpieces} effects. The CLI searches all of them:
                  </p>
                  <code className="mt-4 inline-block rounded-lg bg-raised px-3 py-1.5 font-mono text-xs text-ink">
                    npx components-skill@latest search {filters.q.trim() || "<effect>"}
                  </code>
                </div>
              )}
            </>
          ) : (
            <div className="grid gap-x-12 lg:grid-cols-2">
              {layoutEntries.map((l, i) => (
                <LayoutRow key={l.name} layout={l} index={i} />
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-4 px-4 py-10 font-mono text-[11.5px] text-ink-3 sm:flex-row sm:items-start sm:justify-between sm:px-8">
          <p className="max-w-[62ch] leading-relaxed">
            Each component keeps its own upstream license, not this repo&apos;s Apache-2.0 (
            <a href={`${REPO}/blob/main/ATTRIBUTION.md`} className="underline decoration-line underline-offset-4 hover:text-ink">
              ATTRIBUTION.md
            </a>
            ). Demos run close to upstream defaults; at use time the skill adapts them to your tokens and honours
            prefers-reduced-motion.
          </p>
          <p className="shrink-0">
            {counts.showpieces} effects · {counts.fallbacks} fallbacks · {counts.layouts} layouts
          </p>
        </div>
      </footer>
      {toast.node}
    </div>
  );
}
