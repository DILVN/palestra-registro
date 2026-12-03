import { type CSSProperties, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue } from "framer-motion";

/* ══ Stacked bars ═════════════════════════════════════════
   An alert-volume card: a stack of four sources for every day (or
   week), and under the baseline the few that were escalated.

   ── RUN ALONG IT ────────────────────────────────────────
   The column under the pointer gets a ring round its whole stack,
   the rest step back (their colour mixed toward the slab, never
   faded), and one tooltip glides beside it on a spring with the
   date, the total and what made it up.

   ── DAY / WEEK ──────────────────────────────────────────
   Swaps the dataset; every segment eases to its new height and
   offset a beat after its left neighbour. The same transition
   grows the bars out of the baseline the first time the card is
   seen. */

const DEFAULT_W = 300;
const PAD = 16;
const CH = 104; // room above the baseline
const BH = 22; // room below it for the escalated bars
const SEG_GAP = 2;
const LIFT = 2; // air between the baseline and the bars either side of it
const TIP_W = 152; // room for week labels like "26 ott – 1 nov" plus the total
const SPRING = { type: "spring" as const, stiffness: 380, damping: 34 };

const CATS = ["Direct", "Search", "Social", "Email"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LAST = Date.UTC(2026, 9, 11); // the last day shown, Oct 11
const DAY_MS = 86400000;

type Bar = { vals: number[]; esc: number; label: string; short: string };

/* a small seeded generator: the same chart on every load */
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fmtDay = (ms: number) => {
  const d = new Date(ms);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
};

function makeBars(mode: "Day" | "Week", n: number): Bar[] {
  const rnd = mulberry(mode === "Day" ? 4396 : 9117);
  const base = [520, 360, 210, 260];
  const out: Bar[] = [];
  for (let i = 0; i < 30; i++) {
    const back = 29 - i; // only the last n are kept, so the data does not reshuffle with the count
    if (mode === "Day") {
      const ms = LAST - back * DAY_MS;
      const wd = new Date(ms).getUTCDay();
      const quiet = wd === 0 || wd === 6 ? 0.55 : 1;
      const surge = rnd() < 0.12 ? 1.5 : 1;
      const vals = base.map((b, k) => Math.round(b * quiet * (0.6 + rnd() * 0.8) * (k === 3 ? surge * surge : surge)));
      const esc = Math.round(3 + rnd() * 9 * quiet * surge);
      out.push({ vals, esc, label: fmtDay(ms), short: fmtDay(ms) });
    } else {
      const end = LAST - back * 7 * DAY_MS;
      const start = end - 6 * DAY_MS;
      const vals = base.map((b) => Math.round(b * 5.6 * (0.75 + rnd() * 0.5)));
      const esc = Math.round(30 + rnd() * 44);
      const s = new Date(start), e = new Date(end);
      const label = s.getUTCMonth() === e.getUTCMonth()
        ? `${fmtDay(start)} – ${e.getUTCDate()}`
        : `${fmtDay(start)} – ${fmtDay(end)}`;
      out.push({ vals, esc, label, short: fmtDay(start) });
    }
  }
  return out.slice(30 - n);
}

const fmtNum = (v: number, locale: string) => {
  if (Number.isInteger(v) || Math.abs(v - Math.round(v)) < 1e-9) {
    return Math.round(v).toLocaleString(locale);
  }
  return v.toLocaleString(locale, { maximumFractionDigits: 2 });
};
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);

const emptyBar = (n: number): Bar => ({ vals: Array(n).fill(0), esc: 0, label: "", short: "" });

export function StackedBars({
  colour = "Colour",
  bars = 20,
  gap = 6,
  title = "Traffic",
  unit = "visits",
  dayData,
  weekData,
  categories,
  belowLabel = "Bounced",
  belowUnit,
  modeLabels = ["Day", "Week"],
  locale = "en-US",
  subDay,
  subWeek,
  restLabel,
  legend = false,
}: {
  colour?: "Mono" | "Colour";
  bars?: number;
  gap?: number;
  title?: string;
  unit?: string;
  dayData?: Bar[];
  weekData?: Bar[];
  categories?: readonly string[];
  belowLabel?: string;
  belowUnit?: string;
  modeLabels?: readonly [string, string];
  locale?: string;
  subDay?: string;
  subWeek?: string;
  restLabel?: string;
  legend?: boolean;
}) {
  const modes = modeLabels;
  const cats = categories ?? CATS;
  const nHint = Math.max(2, Math.round(bars));
  const [mode, setMode] = useState<string>(modes[0]);
  const [at, setAt] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const plot = useRef<HTMLDivElement | null>(null);
  /* 300 is the initial fallback; a ResizeObserver on root then follows
     the card so the plot fits a phone (~375px) and the 520px desktop shell */
  const [W, setW] = useState(DEFAULT_W);

  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const apply = () => {
      const w = el.clientWidth;
      if (w > 0) setW(w);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const CW = W - PAD * 2; // the plot's width

  /* grow in once, the first time the card is on screen */
  useEffect(() => {
    const el = root.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setSeen(true); io.disconnect(); }
    }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  const data = useMemo(() => {
    const raw = mode === modes[0]
      ? (dayData ?? makeBars("Day", nHint))
      : (weekData ?? makeBars("Week", nHint));
    if (raw.length >= 2) return raw;
    const pad = emptyBar(cats.length);
    return raw.length === 1 ? [pad, raw[0]] : [pad, emptyBar(cats.length)];
  }, [mode, modes, dayData, weekData, nHint, cats.length]);

  const n = data.length;

  /* geometry: the gap gives way before a bar gets thinner than 3px,
     so 30 bars at the widest gap still draw */
  const g = n > 1 ? Math.max(1, Math.min(gap, (CW - 3 * n) / (n - 1))) : gap;
  const bw = n > 0 ? (CW - g * (n - 1)) / n : CW;
  const r = Math.min(2.5, bw / 2);
  const totals = data.map((b) => sum(b.vals));
  const maxT = Math.max(...totals, 0);
  const maxE = Math.max(...data.map((b) => b.esc), 0);
  const scale = (CH - LIFT - 2 - SEG_GAP * (cats.length - 1)) / (maxT || 1);
  const layout = data.map((b) => {
    let y = 0;
    const segs: { bottom: number; h: number; k: number }[] = [];
    b.vals.forEach((v, k) => {
      /* skip empty categories: no 2px stub and no SEG_GAP for v === 0 */
      if (v <= 0) return;
      const h = Math.max(2, v * scale);
      segs.push({ bottom: y, h, k });
      y += h + SEG_GAP;
    });
    return {
      segs,
      top: segs.length ? y - SEG_GAP : 0,
      /* only a real below-baseline bar when esc > 0; never a fake stub */
      esc: b.esc > 0 ? Math.max(3, (b.esc / (maxE || 1)) * (BH - LIFT - 2)) : 0,
    };
  });

  /* the headline pops in on a change, Price flow's way: every
     character is keyed by a generation, so a new total is new
     elements and each plays one short entrance, left to right.
     The first paint does not play it; only a change does. */
  const total = sum(totals);
  const [gen, setGen] = useState(0);
  const last = useRef(total);
  useEffect(() => {
    if (last.current === total) return;
    last.current = total;
    setGen((g) => g + 1);
  }, [total]);

  /* ring and tooltip: placed at once when they appear, glide after */
  const ringX = useMotionValue(0);
  const ringY = useMotionValue(0);
  const ringH = useMotionValue(0);
  const tipX = useMotionValue(0);
  const tipY = useMotionValue(0);
  const tip = useRef<HTMLDivElement | null>(null);
  const was = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (at === null || at >= n) { was.current = null; return; }
    const L = layout[at];
    const left = at * (bw + g);
    const x = left - 3;
    const up = seen ? L.top : 0;
    const down = seen ? L.esc : 0;
    const y = CH - LIFT - up - 3;
    const h = up + LIFT + 1 + LIFT + down + 6;
    /* beside the column: right while it fits there, else left */
    const right = left + bw + 8;
    const tw = tip.current?.offsetWidth || TIP_W;
    const tx = right + tw <= CW || left - 8 - tw < 0
      ? Math.min(CW - tw, right)
      : left - 8 - tw;
    /* a Settimana tip can list every group plus Corsa; if it is taller
       than the plot, slide it up so it does not cover the axis */
    const plotH = CH + 1 + BH;
    const tipH = tip.current?.offsetHeight ?? 0;
    const ty = tipH > 0 ? Math.min(0, plotH - tipH) : 0;
    const go = (mv: typeof ringX, v: number) => {
      if (was.current === null) mv.set(v);
      else animate(mv, v, SPRING);
    };
    go(ringX, x); go(ringY, y); go(ringH, h); go(tipX, tx); go(tipY, ty);
    was.current = at;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, n, bw, g, mode, seen, CW]);

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const b = plot.current?.getBoundingClientRect();
    if (!b || b.width === 0) return;
    const i = Math.floor(((e.clientX - b.left) / b.width) * n);
    setAt(Math.max(0, Math.min(n - 1, i)));
  };

  const fmt = (v: number) => fmtNum(v, locale);
  const cur = at !== null && at < n ? data[at] : null;
  const active = cur
    ? cur.vals.map((v, k) => ({ v, k })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
    : [];
  const rest = !!cur && totals[at!] === 0 && cur.esc === 0;
  const sub = mode === modes[0]
    ? (subDay ?? `Last ${n} days`)
    : (subWeek ?? `Last ${n} weeks`);
  const modeIndex = mode === modes[1] ? 1 : 0;

  return (
    <div
      ref={root}
      className="stb"
      data-colour={colour === "Colour" ? "on" : "off"}
      data-scrub={cur ? "" : undefined}
      style={{ ["--stb-r" as string]: `${r}px`, ["--stb-rr" as string]: `${r + 3}px` } as CSSProperties}
    >
      <div className="stb-head">
        <div className="stb-titles">
          <div className="stb-title">{title}</div>
          <div className="stb-sub">{sub}</div>
        </div>
        <div className="stb-seg-ctl" data-mode={mode} data-index={modeIndex} data-second={modeIndex === 1 ? "" : undefined} role="tablist">
          <span className="stb-thumb" aria-hidden />
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              data-on={mode === m || undefined}
              className="stb-tab"
              onClick={() => { setMode(m); setAt(null); }}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="stb-figure">
        <span className="stb-num" aria-label={fmt(total)}>
          {fmt(total).split("").map((ch, i) => (
            <span key={`${gen}-${i}`} className="stb-digit" data-pop={gen > 0 || undefined} style={{ ["--i" as string]: i } as CSSProperties} aria-hidden>
              {ch}
            </span>
          ))}
        </span>
        <span className="stb-unit">{unit}</span>
      </div>

      <div
        ref={plot}
        className="stb-plot"
        style={{ height: CH + 1 + BH }}
        onPointerDown={(e) => {
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* scripted */ }
          pick(e);
        }}
        onPointerMove={pick}
        onPointerUp={(e) => {
          try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* scripted */ }
          if (e.pointerType !== "mouse") setAt(null);
        }}
        onPointerCancel={() => setAt(null)}
        onPointerLeave={() => setAt(null)}
      >
        <span className="stb-base" style={{ top: CH }} />
        {data.map((_, i) => (
          <div
            key={i}
            className="stb-col"
            data-on={at === i || undefined}
            style={{ left: i * (bw + g), width: bw, ["--i" as string]: i } as CSSProperties}
          >
            {layout[i].segs.map((s) => (
              <span
                key={s.k}
                className="stb-bar"
                style={{
                  ["--c" as string]: `var(--stb-c${s.k + 1})`,
                  bottom: BH + 1 + LIFT + (seen ? s.bottom : 0),
                  height: seen ? s.h : 0,
                } as CSSProperties}
              />
            ))}
            {layout[i].esc > 0 && (
              <span
                className="stb-esc"
                style={{ top: CH + 1 + LIFT, height: seen ? layout[i].esc : 0 }}
              />
            )}
          </div>
        ))}

        <motion.span
          className="stb-ring"
          aria-hidden
          style={{ x: ringX, y: ringY, height: ringH, width: bw + 6 }}
        />

        <motion.div ref={tip} className="stb-tip" style={{ x: tipX, y: tipY, width: TIP_W }} aria-hidden={!cur}>
          {cur && (
            <>
              <div className="stb-tip-head">
                <span>{cur.label}</span>
                <b>{fmt(totals[at!])}</b>
              </div>
              {rest && restLabel && (
                <div className="stb-tip-row">
                  <span>{restLabel}</span>
                </div>
              )}
              {active.map(({ v, k }) => (
                <div className="stb-tip-row" key={cats[k]}>
                  <i style={{ ["--c" as string]: `var(--stb-c${k + 1})` } as CSSProperties} />
                  <span>{cats[k]}</span>
                  <b>{fmt(v)}</b>
                </div>
              ))}
              {cur.esc > 0 && (
                <div className="stb-tip-row" data-esc="">
                  <i />
                  <span>{belowLabel}</span>
                  <b>{fmt(cur.esc)}{belowUnit ? ` ${belowUnit}` : ""}</b>
                </div>
              )}
            </>
          )}
        </motion.div>
      </div>

      <div className="stb-axis">
        <span>{data[0].short}</span>
        <span>{data[n - 1].short}</span>
      </div>

      {legend && (
        <div className="stb-legend">
          {cats.map((name, k) => (
            <span key={name}>
              <i style={{ ["--c" as string]: `var(--stb-c${k + 1})` } as CSSProperties} />
              {name}
            </span>
          ))}
          <span data-esc="">
            <i />
            {belowLabel}{belowUnit ? ` (${belowUnit})` : ""}
          </span>
        </div>
      )}
    </div>
  );
}
