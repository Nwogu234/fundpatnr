"use client";

import { Fragment, useState, type ReactNode } from "react";
import { STAGE_SHORT } from "@/lib/briefing";
import { askText, statusLabel } from "@/lib/native";
import { DEFAULT_DESIGN, FONTS, palette, slideStyle, themeOf } from "@/lib/deck-design";
import type { DeckDesign, Intake, InvestorSummary, Slide } from "@/lib/types";

/**
 * The founder's investor documents, laid out as designed pages: a 16:9 slide deck and a
 * one-page summary. The same components render on screen and in the PDF print, and the
 * deck can also be downloaded as a PowerPoint file.
 */

const INK = "#0F172A";
const MINT = "#10B981";

/** Highlights [placeholders] so the founder can see what's left to fill. */
function marked(text: string, dark = false): ReactNode {
  const parts = text.split(/(\[[^\]]{2,80}\])/g);
  return parts.map((p, i) =>
    /^\[.*\]$/.test(p) ? (
      <mark key={i} className={`rounded px-[0.2em] ${dark ? "bg-mint/25 text-mint-100" : "bg-mint-50 text-mint-700"}`}>
        {p}
      </mark>
    ) : (
      <Fragment key={i}>{p}</Fragment>
    ),
  );
}

/** Older and template slides have no headline: use the first line, and the rest as points. */
export function slideParts(s: Slide) {
  const lines = s.body.split("\n").map((l) => l.trim()).filter(Boolean);
  const label = s.title.replace(/^\d+[.)]\s*/, "");
  if (s.headline?.trim()) return { label, headline: s.headline.trim(), points: lines };
  return { label, headline: lines[0] ?? label, points: lines.slice(1) };
}

function Mark({ size, bg = INK, fg = MINT }: { size: string; bg?: string; fg?: string }) {
  return (
    <span className="inline-grid shrink-0 place-items-center rounded-[22%]" style={{ width: size, height: size, background: bg }}>
      <svg viewBox="0 0 24 24" style={{ width: "62%", height: "62%" }} fill="none" stroke={fg} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m4 16 5-5 4 3 7-8" />
      </svg>
    </span>
  );
}

/** The founder's logo on a white tile when we have one, otherwise the generic mark. */
function BrandMark({ size, bg, fg, logo }: { size: string; bg?: string; fg?: string; logo?: string }) {
  const [broken, setBroken] = useState(false);
  if (!logo || broken) return <Mark size={size} bg={bg} fg={fg} />;
  return (
    <span className="inline-grid shrink-0 place-items-center overflow-hidden rounded-[22%] bg-white" style={{ width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo} alt="" className="h-[86%] w-[86%] object-contain" onError={() => setBroken(true)} />
    </span>
  );
}

/** Splits "Name: detail" into a bold lead and the rest, for cards and steps. */
function lead(p: string): [string, string] {
  const m = p.match(/^([^:]{2,40}):\s*(.+)$/);
  return m ? [m[1], m[2]] : ["", p];
}

export function SlideView({
  slide,
  index,
  total,
  company,
  founderLine,
  design = DEFAULT_DESIGN,
}: {
  slide: Slide;
  index: number;
  total: number;
  company: string;
  founderLine?: string;
  design?: DeckDesign;
}) {
  const { label, headline, points } = slideParts(slide);
  const { layout, tone } = slideStyle(slide, index, total);
  const c = palette(design, tone);
  const T = themeOf(design);
  const f = FONTS[design.font];
  const dark = tone !== "light";
  const H = ({ size, children, className = "" }: { size: number; children: ReactNode; className?: string }) => (
    <h3 className={`leading-[1.08] ${className}`} style={{ fontFamily: f.heading, fontWeight: f.weight, fontSize: `${size}cqw`, letterSpacing: design.font === "classic" ? "-0.01em" : "-0.025em" }}>
      {children}
    </h3>
  );
  const Label = () => (
    <p className="font-semibold uppercase tracking-[0.18em]" style={{ fontSize: "1.35cqw", color: c.label }}>
      {String(index + 1).padStart(2, "0")} · {label}
    </p>
  );
  const Bullets = ({ size = 2 }: { size?: number }) =>
    points.length ? (
      <ul className="space-y-[1.4cqw]">
        {points.map((p, i) => (
          <li key={i} className="flex gap-[1.6cqw] leading-snug" style={{ fontSize: `${size}cqw`, color: c.muted }}>
            <span className="mt-[0.95cqw] h-[0.35cqw] w-[1.6cqw] shrink-0 rounded-full" style={{ background: c.bar }} />
            <span>{marked(p, dark)}</span>
          </li>
        ))}
      </ul>
    ) : null;
  const Stat = ({ big = false }: { big?: boolean }) =>
    slide.stat ? (
      <div className={big ? "" : "flex w-[27cqw] shrink-0 flex-col justify-center rounded-[1.6cqw] px-[3cqw]"} style={big ? {} : { background: c.panel }}>
        <p className="leading-none" style={{ fontFamily: f.heading, fontWeight: f.weight, fontSize: big ? "13cqw" : "6.4cqw", color: c.accent, letterSpacing: "-0.03em" }}>
          {slide.stat.value}
        </p>
        <p className="mt-[1.4cqw] leading-snug" style={{ fontSize: big ? "2.2cqw" : "1.7cqw", color: c.muted }}>
          {slide.stat.label}
        </p>
      </div>
    ) : null;
  const Footer = () => (
    <div className="mt-[2cqw] flex items-center justify-between" style={{ fontSize: "1.25cqw", color: c.faint }}>
      <span className="flex items-center gap-[1cqw]">
        <BrandMark logo={design.logo} size="2.2cqw" bg={dark ? "rgba(255,255,255,0.1)" : T.dark} fg={tone === "accent" ? c.text : T.accent} />
        {company}
      </span>
      <span>
        {index + 1} / {total}
      </span>
    </div>
  );

  let body: ReactNode;
  if (layout === "title") {
    body = (
      <>
        <BrandMark logo={design.logo} size="5cqw" bg={dark ? "rgba(255,255,255,0.08)" : T.dark} fg={tone === "accent" ? c.text : T.accent} />
        <div className="mt-auto">
          <h2 className="leading-[1.02]" style={{ fontFamily: f.heading, fontWeight: f.weight, fontSize: "7.4cqw", letterSpacing: "-0.03em" }}>{company}</h2>
          <p className="mt-[2cqw] max-w-[70cqw] leading-snug" style={{ fontSize: "2.6cqw", color: c.muted }}>{marked(headline, dark)}</p>
          <div className="mt-[3.5cqw] h-[0.45cqw] w-[9cqw] rounded-full" style={{ background: c.bar }} />
          <p className="mt-[2cqw]" style={{ fontSize: "1.7cqw", color: c.faint }}>{points.length ? marked(points.join(" · "), dark) : founderLine}</p>
        </div>
      </>
    );
  } else if (layout === "statement") {
    body = (
      <>
        <Label />
        <div className="flex flex-1 flex-col justify-center">
          <H size={6}>{marked(headline, dark)}</H>
          {points.length > 0 && <p className="mt-[3cqw] max-w-[80cqw] leading-snug" style={{ fontSize: "2.3cqw", color: c.muted }}>{marked(points.join(" "), dark)}</p>}
        </div>
        <Footer />
      </>
    );
  } else if (layout === "big_number") {
    body = (
      <>
        <Label />
        <div className="mt-[2cqw] flex flex-1 items-center gap-[6cqw]">
          <div className="w-[36cqw] shrink-0">{slide.stat ? <Stat big /> : <H size={5}>{marked(headline, dark)}</H>}</div>
          <div className="min-w-0 flex-1">
            {slide.stat && <H size={3.6}>{marked(headline, dark)}</H>}
            <div className="mt-[2.6cqw]">
              <Bullets size={1.9} />
            </div>
          </div>
        </div>
        <Footer />
      </>
    );
  } else if (layout === "split") {
    body = (
      <div className="-mx-[6.5cqw] -my-[5.5cqw] flex h-[calc(100%+11cqw)]">
        <div className="flex w-[42%] flex-col px-[5cqw] py-[5.5cqw]" style={{ background: tone === "light" ? T.dark : c.panel, color: "#FFFFFF" }}>
          <p className="font-semibold uppercase tracking-[0.18em]" style={{ fontSize: "1.35cqw", color: T.accent }}>
            {String(index + 1).padStart(2, "0")} · {label}
          </p>
          <div className="flex flex-1 items-center">
            <H size={4}>{marked(headline, true)}</H>
          </div>
        </div>
        <div className="flex flex-1 flex-col px-[5cqw] py-[5.5cqw]">
          <div className="flex flex-1 flex-col justify-center gap-[3cqw]">
            {slide.stat && (
              <div>
                <p className="leading-none" style={{ fontFamily: f.heading, fontWeight: f.weight, fontSize: "6cqw", color: c.accent }}>{slide.stat.value}</p>
                <p className="mt-[1cqw]" style={{ fontSize: "1.7cqw", color: c.muted }}>{slide.stat.label}</p>
              </div>
            )}
            <Bullets size={2} />
          </div>
          <div className="text-right" style={{ fontSize: "1.25cqw", color: c.faint }}>{index + 1} / {total}</div>
        </div>
      </div>
    );
  } else if (layout === "quote") {
    body = (
      <>
        <Label />
        <div className="flex flex-1 flex-col justify-center">
          <span className="leading-none" style={{ fontFamily: "Georgia, serif", fontSize: "12cqw", color: c.accent, height: "6cqw" }} aria-hidden>
            &ldquo;
          </span>
          <p className="max-w-[82cqw] leading-[1.2]" style={{ fontFamily: f.heading, fontWeight: design.font === "bold" ? 700 : f.weight, fontSize: "4.2cqw", fontStyle: design.font === "classic" ? "italic" : "normal" }}>
            {marked(headline.replace(/^["“]|["”]$/g, ""), dark)}
          </p>
          {points[0] && <p className="mt-[2.6cqw] font-medium" style={{ fontSize: "1.9cqw", color: c.label }}>— {marked(points[0], dark)}</p>}
          {points.length > 1 && <p className="mt-[1cqw]" style={{ fontSize: "1.7cqw", color: c.muted }}>{marked(points.slice(1).join(" "), dark)}</p>}
        </div>
        <Footer />
      </>
    );
  } else if (layout === "steps" || layout === "cards") {
    const items = points.slice(0, 4);
    body = (
      <>
        <Label />
        <div className="mt-[2.2cqw]">
          <H size={3.8}>{marked(headline, dark)}</H>
        </div>
        <div className="mt-auto grid gap-[2cqw]" style={{ gridTemplateColumns: `repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))` }}>
          {items.map((p, i) => {
            const [b, r] = lead(p);
            return layout === "steps" ? (
              <div key={i} className="relative">
                <div className="flex items-center">
                  <span className="grid h-[4.4cqw] w-[4.4cqw] shrink-0 place-items-center rounded-full font-semibold" style={{ background: c.accent, color: tone === "accent" ? T.accent : T.onAccent, fontSize: "1.9cqw" }}>
                    {i + 1}
                  </span>
                  {i < items.length - 1 && <span className="ml-[1.2cqw] h-[0.25cqw] flex-1 rounded-full" style={{ background: c.panel }} />}
                </div>
                {b && <p className="mt-[1.8cqw] font-semibold" style={{ fontSize: "1.9cqw" }}>{marked(b, dark)}</p>}
                <p className="mt-[0.8cqw] leading-snug" style={{ fontSize: "1.7cqw", color: c.muted }}>{marked(r, dark)}</p>
              </div>
            ) : (
              <div key={i} className="rounded-[1.4cqw] p-[2.2cqw]" style={{ background: c.panel }}>
                <span className="block h-[0.45cqw] w-[3cqw] rounded-full" style={{ background: c.bar }} />
                {b && <p className="mt-[1.6cqw] font-semibold leading-snug" style={{ fontSize: "1.9cqw" }}>{marked(b, dark)}</p>}
                <p className="mt-[0.8cqw] leading-snug" style={{ fontSize: "1.65cqw", color: c.muted }}>{marked(r, dark)}</p>
              </div>
            );
          })}
        </div>
        <div className="mt-[3cqw]" />
        <Footer />
      </>
    );
  } else {
    body = (
      <>
        <Label />
        <div className="mt-[2.4cqw] flex flex-1 gap-[5cqw]">
          <div className="flex min-w-0 flex-1 flex-col">
            <H size={points.length > 3 ? 3.9 : 4.4}>{marked(headline, dark)}</H>
            <div className="mt-[3.2cqw]">
              <Bullets />
            </div>
          </div>
          <Stat />
        </div>
        <Footer />
      </>
    );
  }

  return (
    <div
      className="deck-slide relative aspect-[16/9] w-full overflow-hidden rounded-[1.2cqw] [container-type:inline-size]"
      style={{ background: c.bg, color: c.text, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
    >
      {layout !== "split" && <div className="pointer-events-none absolute -right-[12cqw] -top-[18cqw] h-[42cqw] w-[42cqw] rounded-full" style={{ background: c.shape }} />}
      <div className="relative flex h-full flex-col px-[6.5cqw] py-[5.5cqw]">{body}</div>
    </div>
  );
}

/** The few answers the one-page summary prints, so a shared page never carries the rest. */
export type SummaryIntake = Pick<Intake, "founderName" | "stage" | "status" | "location" | "ask" | "askLocal" | "askLocal">;

export function SummaryPage({ company, summary, intake, design = DEFAULT_DESIGN, contact }: { company: string; summary: InvestorSummary; intake: SummaryIntake; design?: DeckDesign; contact?: string }) {
  const T = themeOf(design);
  const accent = design.brand && design.useBrand !== false ? T.accentInk : MINT;
  const facts: [string, string][] = [
    ["Raising", intake.ask ? askText(intake) : "[amount]"],
    ["Stage", STAGE_SHORT[intake.stage] || "[stage]"],
    ["Based in", intake.location.trim() || "[city]"],
    ["Company", intake.status === "uk_ltd" ? "UK Ltd · SEIS eligible" : (statusLabel(intake) || "[status]")],
  ];
  const ask = summary.sections.find((s) => /ask/i.test(s.title));
  const rest = summary.sections.filter((s) => s !== ask);
  return (
    <div className="summary-page mx-auto w-full max-w-[820px] bg-white text-ink" style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
      <div className="px-[7%] pb-[6%] pt-[6%]">
        <div className="flex items-start justify-between gap-6">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: accent }}>Investor summary</p>
            <h1 className="mt-2 font-display text-[30px] font-semibold leading-tight tracking-tight">{company}</h1>
            <p className="mt-1.5 max-w-[520px] text-[15px] leading-snug text-ink-600">{marked(summary.tagline)}</p>
          </div>
          <BrandMark logo={design.logo} size="40px" />
        </div>
        <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-ink-100 sm:grid-cols-4">
          {facts.map(([k, v]) => (
            <div key={k} className="bg-paper px-3.5 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-400">{k}</p>
              <p className="mt-0.5 text-[13px] font-medium">{marked(v)}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {rest.map((s, i) => (
            <section key={i} className="break-inside-avoid">
              <h2 className="flex items-center gap-2 font-display text-[14px] font-semibold">
                <span className="h-[3px] w-4 rounded-full" style={{ background: design.brand && design.useBrand !== false ? T.accent : MINT }} />
                {s.title}
              </h2>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-600">{marked(s.body)}</p>
            </section>
          ))}
        </div>
        {ask && (
          <section className="mt-6 rounded-xl px-5 py-4" style={{ background: design.brand && design.useBrand !== false ? T.soft : "#ECFDF5" }}>
            <h2 className="font-display text-[14px] font-semibold" style={{ color: design.brand && design.useBrand !== false ? T.accentInk : "#047857" }}>{ask.title}</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink">{marked(ask.body)}</p>
          </section>
        )}
        <p className="mt-6 border-t border-ink-100 pt-3 text-[12px] text-ink-400">
          {intake.founderName.trim() || "[Your name]"}, founder{contact === undefined ? " · [email] · [phone or website]" : contact && ` · ${contact}`}
        </p>
      </div>
    </div>
  );
}

/** Builds an editable PowerPoint file in the browser. It also opens in Keynote, Google Slides and Canva. */
export async function downloadPptx(slides: Slide[], company: string, founderLine: string, design: DeckDesign = DEFAULT_DESIGN) {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  pptx.title = `${company} pitch deck`;
  const t = themeOf(design);
  const logo = design.logo ? await logoPng(design.logo) : null;
  const fnt = FONTS[design.font];
  const hx = (c: string) => c.replace("#", "").slice(0, 6).toUpperCase();
  const body = "Arial";
  const W = 13.333;

  slides.forEach((s, i) => {
    const { label, headline, points } = slideParts(s);
    const { layout, tone } = slideStyle(s, i, slides.length);
    const onAccentWhite = t.onAccent === "#FFFFFF";
    const col =
      tone === "dark"
        ? { bg: t.dark, text: "FFFFFF", muted: "D0D5DD", faint: "8A94A6", accent: hx(t.accent), label: hx(t.accent), panel: "FFFFFF", panelT: 92 }
        : tone === "accent"
          ? { bg: t.accent, text: hx(t.onAccent), muted: onAccentWhite ? "F1F5F9" : "333333", faint: onAccentWhite ? "E2E8F0" : "555555", accent: hx(t.onAccent), label: hx(t.onAccent), panel: onAccentWhite ? "FFFFFF" : "000000", panelT: onAccentWhite ? 85 : 92 }
          : { bg: t.light, text: hx(t.text), muted: hx(t.muted), faint: hx(t.muted), accent: hx(t.accent), label: hx(t.accentInk), panel: hx(t.soft), panelT: 0 };
    const sl = pptx.addSlide();
    sl.background = { color: hx(col.bg) };
    const heading = (text: string, o: Record<string, unknown>) =>
      sl.addText(text, { fontFace: fnt.pptx, bold: fnt.pptxBold, color: col.text, valign: "top", ...o });
    const labelText = () =>
      sl.addText(`${String(i + 1).padStart(2, "0")} · ${label.toUpperCase()}`, { x: 0.85, y: 0.6, w: 9, h: 0.4, fontFace: body, fontSize: 11, bold: true, color: col.label, charSpacing: 2 });
    const bullets = (x: number, y: number, w: number, h: number, size = 17) =>
      points.length &&
      sl.addText(
        points.map((p) => ({ text: p, options: { bullet: { code: "2014" }, paraSpaceAfter: 10 } })),
        { x, y, w, h, fontFace: body, fontSize: size, color: col.muted, valign: "top" },
      );
    const footer = () => {
      sl.addText(company, { x: 0.85, y: 6.75, w: 6, h: 0.35, fontFace: body, fontSize: 10, color: col.faint });
      sl.addText(`${i + 1} / ${slides.length}`, { x: 10.5, y: 6.75, w: 2, h: 0.35, fontFace: body, fontSize: 10, color: col.faint, align: "right" });
    };
    const circle = () =>
      sl.addShape(pptx.ShapeType.ellipse, { x: 10.6, y: -2.4, w: 5.6, h: 5.6, fill: { color: tone === "light" ? hx(t.soft) : col.accent, transparency: tone === "light" ? 0 : 86 }, line: { type: "none" } });

    if (logo) {
      const h = layout === "title" ? 0.9 : 0.32;
      const w = Math.min(h * logo.ratio, layout === "title" ? 3 : 1.2);
      if (layout === "title") sl.addImage({ data: logo.data, x: 0.85, y: 1.2, w, h: w / logo.ratio });
      else sl.addImage({ data: logo.data, x: W - 0.85 - w, y: 0.6, w, h: w / logo.ratio });
    }
    if (layout === "title") {
      circle();
      heading(company, { x: 0.85, y: 3.0, w: 11.5, h: 1.3, fontSize: 54 });
      sl.addText(headline, { x: 0.85, y: 4.3, w: 9.5, h: 0.9, fontFace: body, fontSize: 20, color: col.muted, valign: "top" });
      sl.addShape(pptx.ShapeType.rect, { x: 0.85, y: 5.45, w: 1.2, h: 0.06, fill: { color: col.accent }, line: { type: "none" } });
      sl.addText(points.length ? points.join(" · ") : founderLine, { x: 0.85, y: 5.7, w: 11, h: 0.5, fontFace: body, fontSize: 14, color: col.faint });
      return;
    }
    if (layout === "split") {
      sl.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: W * 0.42, h: 7.5, fill: { color: tone === "light" ? hx(t.dark) : col.panel, transparency: tone === "light" ? 0 : col.panelT }, line: { type: "none" } });
      sl.addText(`${String(i + 1).padStart(2, "0")} · ${label.toUpperCase()}`, { x: 0.7, y: 0.6, w: 4.6, h: 0.4, fontFace: body, fontSize: 11, bold: true, color: hx(t.accent), charSpacing: 2 });
      sl.addText(headline, { x: 0.7, y: 1.6, w: 4.4, h: 4.4, fontFace: fnt.pptx, bold: fnt.pptxBold, fontSize: 28, color: "FFFFFF", valign: "middle" });
      let y = 1.4;
      if (s.stat) {
        sl.addText(s.stat.value, { x: 6.3, y, w: 6, h: 1.1, fontFace: fnt.pptx, bold: true, fontSize: 44, color: col.accent });
        sl.addText(s.stat.label, { x: 6.3, y: y + 1.1, w: 6, h: 0.5, fontFace: body, fontSize: 14, color: col.muted });
        y += 2;
      }
      bullets(6.3, y, 6.2, 5.8 - y);
      sl.addText(`${i + 1} / ${slides.length}`, { x: 10.5, y: 6.75, w: 2, h: 0.35, fontFace: body, fontSize: 10, color: col.faint, align: "right" });
      return;
    }
    circle();
    labelText();
    if (layout === "statement") {
      heading(headline, { x: 0.85, y: 2.0, w: 11.4, h: 2.6, fontSize: 40, valign: "middle" });
      if (points.length) sl.addText(points.join(" "), { x: 0.85, y: 4.7, w: 11, h: 1.2, fontFace: body, fontSize: 18, color: col.muted, valign: "top" });
    } else if (layout === "quote") {
      sl.addText("\u201C", { x: 0.75, y: 1.1, w: 1.5, h: 1.2, fontFace: "Georgia", fontSize: 96, color: col.accent });
      heading(headline.replace(/^["“]|["”]$/g, ""), { x: 0.85, y: 2.2, w: 11.2, h: 2.6, fontSize: 30, italic: design.font === "classic" });
      if (points[0]) sl.addText(`— ${points[0]}`, { x: 0.85, y: 4.9, w: 11, h: 0.5, fontFace: body, fontSize: 15, bold: true, color: col.label });
      if (points.length > 1) sl.addText(points.slice(1).join(" "), { x: 0.85, y: 5.4, w: 11, h: 0.8, fontFace: body, fontSize: 13, color: col.muted, valign: "top" });
    } else if (layout === "big_number") {
      if (s.stat) {
        sl.addText(s.stat.value, { x: 0.85, y: 1.8, w: 5.0, h: 2.0, fontFace: fnt.pptx, bold: true, fontSize: 88, color: col.accent, fit: "shrink" });
        sl.addText(s.stat.label, { x: 0.85, y: 3.9, w: 5.0, h: 0.9, fontFace: body, fontSize: 17, color: col.muted, valign: "top" });
        heading(headline, { x: 6.4, y: 1.8, w: 6.2, h: 1.6, fontSize: 26 });
        bullets(6.4, 3.5, 6.2, 2.9, 15);
      } else {
        heading(headline, { x: 0.85, y: 1.8, w: 5.0, h: 3.0, fontSize: 32 });
        bullets(6.4, 1.9, 6.2, 4.4, 16);
      }
    } else if (layout === "steps" || layout === "cards") {
      heading(headline, { x: 0.85, y: 1.15, w: 11.6, h: 1.5, fontSize: 28 });
      const items = points.slice(0, 4);
      const n = Math.max(items.length, 1);
      const gap = 0.3;
      const cw = (11.6 - gap * (n - 1)) / n;
      items.forEach((p, k) => {
        const m = p.match(/^([^:]{2,40}):\s*(.+)$/);
        const [b, r] = m ? [m[1], m[2]] : ["", p];
        const x = 0.85 + k * (cw + gap);
        if (layout === "steps") {
          sl.addShape(pptx.ShapeType.ellipse, { x, y: 3.4, w: 0.6, h: 0.6, fill: { color: col.accent }, line: { type: "none" } });
          sl.addText(String(k + 1), { x, y: 3.4, w: 0.6, h: 0.6, fontFace: body, fontSize: 15, bold: true, color: tone === "accent" ? hx(t.accent) : hx(t.onAccent), align: "center", valign: "middle" });
          if (k < n - 1) sl.addShape(pptx.ShapeType.rect, { x: x + 0.75, y: 3.68, w: cw - 0.6, h: 0.04, fill: { color: tone === "light" ? hx(t.soft) : col.panel, transparency: col.panelT }, line: { type: "none" } });
          if (b) sl.addText(b, { x, y: 4.2, w: cw, h: 0.5, fontFace: body, fontSize: 15, bold: true, color: col.text });
          sl.addText(r, { x, y: b ? 4.7 : 4.2, w: cw, h: 1.6, fontFace: body, fontSize: 13, color: col.muted, valign: "top" });
        } else {
          sl.addShape(pptx.ShapeType.roundRect, { x, y: 3.2, w: cw, h: 3.0, fill: { color: col.panel, transparency: col.panelT }, line: { type: "none" }, rectRadius: 0.15 });
          sl.addShape(pptx.ShapeType.rect, { x: x + 0.3, y: 3.5, w: 0.45, h: 0.06, fill: { color: col.accent }, line: { type: "none" } });
          if (b) sl.addText(b, { x: x + 0.3, y: 3.75, w: cw - 0.6, h: 0.6, fontFace: body, fontSize: 15, bold: true, color: col.text, valign: "top" });
          sl.addText(r, { x: x + 0.3, y: b ? 4.35 : 3.75, w: cw - 0.6, h: 1.7, fontFace: body, fontSize: 12.5, color: col.muted, valign: "top" });
        }
      });
    } else {
      const textW = s.stat ? 7.6 : 11.6;
      heading(headline, { x: 0.85, y: 1.15, w: textW, h: 1.6, fontSize: points.length > 3 ? 30 : 34 });
      bullets(0.85, 3.0, textW, 3.3);
      if (s.stat) {
        sl.addShape(pptx.ShapeType.roundRect, { x: 9.0, y: 1.6, w: 3.5, h: 3.6, fill: { color: col.panel, transparency: col.panelT }, line: { type: "none" }, rectRadius: 0.2 });
        sl.addText(s.stat.value, { x: 9.25, y: 2.2, w: 3.1, h: 1.3, fontFace: fnt.pptx, bold: true, fontSize: 44, color: col.accent, fit: "shrink" });
        sl.addText(s.stat.label, { x: 9.25, y: 3.5, w: 3.1, h: 1.2, fontFace: body, fontSize: 14, color: col.muted, valign: "top" });
      }
    }
    footer();
  });
  await pptx.writeFile({ fileName: `${company.replace(/[^\w\- ]+/g, "").trim() || "pitch"} deck.pptx` });
}

/** Loads the logo through our own server and turns it into a PNG PowerPoint can embed (SVGs included). */
async function logoPng(src: string): Promise<{ data: string; ratio: number } | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const w = img.naturalWidth || 256;
    const h = img.naturalHeight || 256;
    const scale = Math.min(1, 600 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL("image/png"), ratio: w / h };
  } catch {
    return null;
  }
}
