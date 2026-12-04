"use client";

import { Fragment, type ReactNode } from "react";
import { formatGBP, stageLabel, STATUS_LABEL } from "@/lib/briefing";
import type { Intake, InvestorSummary, Slide } from "@/lib/types";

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

function Mark({ size, dark }: { size: string; dark?: boolean }) {
  return (
    <span className="inline-grid place-items-center rounded-[22%]" style={{ width: size, height: size, background: dark ? "#ffffff14" : INK }}>
      <svg viewBox="0 0 24 24" style={{ width: "62%", height: "62%" }} fill="none" stroke={MINT} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m4 16 5-5 4 3 7-8" />
      </svg>
    </span>
  );
}

export function SlideView({ slide, index, total, company, founderLine }: { slide: Slide; index: number; total: number; company: string; founderLine?: string }) {
  const { label, headline, points } = slideParts(slide);
  const first = index === 0;
  const last = index === total - 1 && /ask/i.test(label);
  const dark = first || last;
  return (
    <div
      className="deck-slide relative aspect-[16/9] w-full overflow-hidden rounded-[1.2cqw] [container-type:inline-size]"
      style={{ background: dark ? INK : "#ffffff", color: dark ? "#ffffff" : INK, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
    >
      {/* soft accent shape */}
      <div className="pointer-events-none absolute -right-[12cqw] -top-[18cqw] h-[42cqw] w-[42cqw] rounded-full" style={{ background: dark ? "#10B98122" : "#ECFDF5" }} />
      <div className="relative flex h-full flex-col px-[6.5cqw] py-[5.5cqw]">
        {first ? (
          <>
            <Mark size="5cqw" dark />
            <div className="mt-auto">
              <h2 className="font-display font-semibold leading-[1.02] tracking-tight" style={{ fontSize: "7.4cqw" }}>{company}</h2>
              <p className="mt-[2cqw] max-w-[70cqw] leading-snug text-mint-100" style={{ fontSize: "2.6cqw" }}>{marked(headline, true)}</p>
              <div className="mt-[3.5cqw] h-[0.45cqw] w-[9cqw] rounded-full" style={{ background: MINT }} />
              <p className="mt-[2cqw] text-white/70" style={{ fontSize: "1.7cqw" }}>{points.length ? marked(points.join(" · "), true) : founderLine}</p>
            </div>
          </>
        ) : (
          <>
            <p className="font-semibold uppercase tracking-[0.18em]" style={{ fontSize: "1.35cqw", color: MINT }}>
              {String(index + 1).padStart(2, "0")} · {label}
            </p>
            <div className={`mt-[2.4cqw] flex flex-1 gap-[5cqw] ${slide.stat ? "" : ""}`}>
              <div className="flex min-w-0 flex-1 flex-col">
                <h3 className="font-display font-semibold leading-[1.08] tracking-tight" style={{ fontSize: points.length > 3 ? "3.9cqw" : "4.4cqw" }}>
                  {marked(headline, dark)}
                </h3>
                {points.length > 0 && (
                  <ul className="mt-[3.2cqw] space-y-[1.4cqw]">
                    {points.map((p, i) => (
                      <li key={i} className="flex gap-[1.6cqw] leading-snug" style={{ fontSize: "2cqw", color: dark ? "#ffffffcc" : "#334155" }}>
                        <span className="mt-[0.95cqw] h-[0.35cqw] w-[1.6cqw] shrink-0 rounded-full" style={{ background: MINT }} />
                        <span>{marked(p, dark)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {slide.stat && (
                <div className="flex w-[27cqw] shrink-0 flex-col justify-center rounded-[1.6cqw] px-[3cqw]" style={{ background: dark ? "#ffffff0f" : "#F8FAFC" }}>
                  <p className="font-display font-semibold leading-none tracking-tight" style={{ fontSize: "6.4cqw", color: MINT }}>
                    {slide.stat.value}
                  </p>
                  <p className="mt-[1.4cqw] leading-snug" style={{ fontSize: "1.7cqw", color: dark ? "#ffffffb3" : "#64748B" }}>
                    {slide.stat.label}
                  </p>
                </div>
              )}
            </div>
            <div className="mt-[2cqw] flex items-center justify-between" style={{ fontSize: "1.25cqw", color: dark ? "#ffffff80" : "#94A3B8" }}>
              <span className="flex items-center gap-[1cqw]">
                <Mark size="2.2cqw" dark={dark} />
                {company}
              </span>
              <span>
                {index + 1} / {total}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function SummaryPage({ company, summary, intake }: { company: string; summary: InvestorSummary; intake: Intake }) {
  const facts: [string, string][] = [
    ["Raising", intake.ask ? formatGBP(intake.ask) : "[amount]"],
    ["Stage", stageLabel(intake.stage) || "[stage]"],
    ["Based in", intake.location.trim() || "[city]"],
    ["Company", intake.status === "uk_ltd" ? "UK Ltd · SEIS eligible" : (STATUS_LABEL[intake.status] ?? "[status]")],
  ];
  const ask = summary.sections.find((s) => /ask/i.test(s.title));
  const rest = summary.sections.filter((s) => s !== ask);
  return (
    <div className="summary-page mx-auto w-full max-w-[820px] bg-white text-ink" style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
      <div className="px-[7%] pb-[6%] pt-[6%]">
        <div className="flex items-start justify-between gap-6">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: MINT }}>Investor summary</p>
            <h1 className="mt-2 font-display text-[30px] font-semibold leading-tight tracking-tight">{company}</h1>
            <p className="mt-1.5 max-w-[520px] text-[15px] leading-snug text-ink-600">{marked(summary.tagline)}</p>
          </div>
          <Mark size="40px" />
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
                <span className="h-[3px] w-4 rounded-full" style={{ background: MINT }} />
                {s.title}
              </h2>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-600">{marked(s.body)}</p>
            </section>
          ))}
        </div>
        {ask && (
          <section className="mt-6 rounded-xl px-5 py-4" style={{ background: "#ECFDF5" }}>
            <h2 className="font-display text-[14px] font-semibold text-mint-700">{ask.title}</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink">{marked(ask.body)}</p>
          </section>
        )}
        <p className="mt-6 border-t border-ink-100 pt-3 text-[12px] text-ink-400">
          {intake.founderName.trim() || "[Your name]"}, founder · [email] · [phone or website]
        </p>
      </div>
    </div>
  );
}

/** Builds an editable PowerPoint file in the browser. It also opens in Keynote, Google Slides and Canva. */
export async function downloadPptx(slides: Slide[], company: string, founderLine: string) {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  pptx.title = `${company} pitch deck`;
  const font = "Arial";
  const ink = "0F172A";
  const mint = "10B981";
  slides.forEach((s, i) => {
    const { label, headline, points } = slideParts(s);
    const first = i === 0;
    const dark = first || (i === slides.length - 1 && /ask/i.test(label));
    const sl = pptx.addSlide();
    sl.background = { color: dark ? ink : "FFFFFF" };
    sl.addShape(pptx.ShapeType.ellipse, { x: 10.6, y: -2.4, w: 5.6, h: 5.6, fill: { color: dark ? "173A3A" : "ECFDF5" }, line: { type: "none" } });
    if (first) {
      sl.addText(company, { x: 0.85, y: 3.1, w: 11.5, h: 1.2, fontFace: font, fontSize: 54, bold: true, color: "FFFFFF" });
      sl.addText(headline, { x: 0.85, y: 4.3, w: 9.5, h: 0.9, fontFace: font, fontSize: 20, color: "D1FAE5", valign: "top" });
      sl.addShape(pptx.ShapeType.rect, { x: 0.85, y: 5.45, w: 1.2, h: 0.06, fill: { color: mint }, line: { type: "none" } });
      sl.addText(points.length ? points.join(" · ") : founderLine, { x: 0.85, y: 5.7, w: 11, h: 0.5, fontFace: font, fontSize: 14, color: "B8C0CC" });
      return;
    }
    sl.addText(`${String(i + 1).padStart(2, "0")} · ${label.toUpperCase()}`, { x: 0.85, y: 0.6, w: 9, h: 0.4, fontFace: font, fontSize: 11, bold: true, color: mint, charSpacing: 2 });
    const textW = s.stat ? 7.6 : 11.6;
    sl.addText(headline, { x: 0.85, y: 1.15, w: textW, h: 1.6, fontFace: font, fontSize: points.length > 3 ? 30 : 34, bold: true, color: dark ? "FFFFFF" : ink, valign: "top" });
    if (points.length) {
      sl.addText(
        points.map((p) => ({ text: p, options: { bullet: { code: "2014" }, paraSpaceAfter: 10 } })),
        { x: 0.85, y: 3.0, w: textW, h: 3.3, fontFace: font, fontSize: 17, color: dark ? "D9DDE3" : "334155", valign: "top" },
      );
    }
    if (s.stat) {
      sl.addShape(pptx.ShapeType.roundRect, { x: 9.0, y: 1.6, w: 3.5, h: 3.6, fill: { color: dark ? "1E293B" : "F8FAFC" }, line: { type: "none" }, rectRadius: 0.2 });
      sl.addText(s.stat.value, { x: 9.25, y: 2.2, w: 3.1, h: 1.3, fontFace: font, fontSize: 48, bold: true, color: mint });
      sl.addText(s.stat.label, { x: 9.25, y: 3.5, w: 3.1, h: 1.2, fontFace: font, fontSize: 14, color: dark ? "B8C0CC" : "64748B", valign: "top" });
    }
    sl.addText(company, { x: 0.85, y: 6.75, w: 6, h: 0.35, fontFace: font, fontSize: 10, color: dark ? "8A94A6" : "94A3B8" });
    sl.addText(`${i + 1} / ${slides.length}`, { x: 10.5, y: 6.75, w: 2, h: 0.35, fontFace: font, fontSize: 10, color: dark ? "8A94A6" : "94A3B8", align: "right" });
  });
  await pptx.writeFile({ fileName: `${company.replace(/[^\w\- ]+/g, "").trim() || "pitch"} deck.pptx` });
}
