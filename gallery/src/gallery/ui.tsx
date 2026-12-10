import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The one badge the gallery uses (#73). Every tone was measured against the
 * surface it sits on in both themes and clears 4.5:1 (index.css lists the
 * token values):
 *
 *   neutral  --ink-2 on --panel        dark 8.8:1, light 9.6:1
 *   stage    #d4d4d4 on the preview stage, which is dark in both themes, 12.7:1
 *   warn     --warn on --warn-bg       dark 10.9:1, light 6.4:1
 */
type Tone = "neutral" | "stage" | "warn";

const TONES: Record<Tone, string> = {
  neutral: "border-line text-ink-2",
  stage: "border-neutral-700 bg-neutral-950/85 text-neutral-300",
  warn: "border-warn/50 bg-warn-bg text-warn",
};

export function Badge({ tone = "neutral", className = "", children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] font-medium leading-4 tracking-tight ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/** A toggle chip: a real button with aria-pressed, so its state is announced. */
export function Chip({
  pressed,
  onClick,
  children,
  label,
}: {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
      className={`rounded-md border px-2.5 py-1 font-mono text-[11.5px] transition-[color,background-color,border-color,transform] duration-200 active:scale-[0.97] ${
        pressed
          ? "border-accent/70 bg-accent/10 text-ink"
          : "border-line text-ink-2 hover:border-ink-3 hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Copy text, falling back to a hidden textarea where the async clipboard API
 * is missing or refused (an http preview, an iframe without permission).
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok: boolean;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

/** One polite live region for every confirmation, so screen readers hear it too. */
export function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((m: string) => {
    window.clearTimeout(timer.current);
    setMessage(m);
    timer.current = window.setTimeout(() => setMessage(null), 2600);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const node = (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      {message && (
        <p className="max-w-[min(36rem,100%)] truncate rounded-lg border border-line bg-raised px-4 py-2 font-mono text-xs text-ink shadow-[0_12px_40px_-12px_rgb(0_0_0/0.6)]">
          {message}
        </p>
      )}
    </div>
  );
  return { show, node };
}

/**
 * Mount `children` only while this box is within `margin` of the viewport,
 * and show `fallback` otherwise. The WebGL/canvas demos each hold a GPU
 * context and an animation loop; browsers cap live WebGL contexts at around
 * 16, and a loop nobody can see is wasted battery. Unmounting off-screen
 * releases both, and scrolling back remounts the real effect.
 */
export function NearView({ children, fallback, margin = "300px" }: { children: ReactNode; fallback: ReactNode; margin?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);
  return (
    <div ref={ref} className="w-full">
      {near ? children : fallback}
    </div>
  );
}

/** Small stroke icons, drawn here so the gallery ships no icon library. */
const iconProps = {
  width: 14,
  height: 14,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const CopyIcon = () => (
  <svg {...iconProps}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
  </svg>
);

export const PauseIcon = () => (
  <svg {...iconProps}>
    <path d="M5.5 3.5v9M10.5 3.5v9" />
  </svg>
);

export const PlayIcon = () => (
  <svg {...iconProps}>
    <path d="M5 3.2v9.6l7.5-4.8z" />
  </svg>
);

export const ArrowIcon = () => (
  <svg {...iconProps}>
    <path d="M4 12 12 4M6 4h6v6" />
  </svg>
);
