"use client";

import { useState } from "react";
import { CountUp } from "@/components/motion";
import { PartnerNote } from "@/components/partner";

/** Four very different businesses, so a visitor can open the one closest to theirs. All are made up and labelled as examples. */
const PLANS = [
  {
    tab: "Clothing shop, Lagos", name: "Amaka Styles", line: "Ready-to-wear clothes for working women · Lagos · Selling · Needs ₦5m",
    first: "Grants",
    why: ["A grant is money you don't pay back, and you keep all of your business.", "A registered business name is enough for many grants. You don't need a limited company first.", "You already have sales, so you can show funders that customers want your clothes."],
    also: "a small business loan, if the repayments fit your monthly sales.",
    later: "investors. You'd need a limited company first, and you can grow without one.",
    done: ["What your business does", "Who your customers are", "What you'll spend the money on", "A registered business name"],
    todo: ["6 months of sales records", "A business bank account", "Proof that customers come back"],
    note: "Start writing down every sale this week. Grants and lenders both ask for sales records.",
  },
  {
    tab: "Bakery, Sheffield", name: "Crumb & Co", line: "Bread and cakes, from a shop and to local cafes · Sheffield · Selling · Needs £25k",
    first: "Grants",
    why: ["Some councils and growth hubs help small businesses pay for equipment.", "You don't pay a grant back, and you keep all of your business.", "Training an apprentice is a result many funders like to pay for."],
    also: "a government-backed Start Up Loan, if your business is still young.",
    later: "investors. Most look for businesses that can grow much faster than a bakery.",
    done: ["What your business does", "Who your customers are", "What you'll spend the money on", "A registered company"],
    todo: ["6 months of sales records", "A quote for the new oven", "Letters from two cafes you supply"],
    note: "Get a written quote for the oven. Funders want to see where the price came from.",
  },
  {
    tab: "Poultry farm, Kumasi", name: "Green Yard Farm", line: "Eggs for shops and hotels · Kumasi · Selling · Needs GH₵100k",
    first: "Grants",
    why: ["Many funders in Africa set money aside for farming and food.", "You don't pay a grant back, and you keep all of your farm.", "12 shops buying every week shows funders that the demand is real."],
    also: "a farm loan or a cooperative, if repayments can follow your egg sales.",
    later: "investors. They come in when a farm is much bigger, or sells across the country.",
    done: ["What your business does", "Who your customers are", "What you'll spend the money on", "Proof that customers come back"],
    todo: ["A registered business name", "6 months of sales records", "A business bank account"],
    note: "Register your business name next. Most funders won't pay money into a personal account.",
  },
  {
    tab: "Booking app, Leeds", name: "Physiobook", line: "Booking app for physio clinics · Leeds · Testing it · Needs £50k",
    first: "Angel investors who can use SEIS",
    why: ["£50k is one angel investor, or two to four smaller ones together.", "As a UK company you can offer SEIS, which lets each investor claim back up to half of what they put in.", "12 clinics have already tried the app, and investors ask for that first."],
    also: "a health innovation grant, at the same time.",
    later: "big investment funds. The least they invest is more than you need.",
    done: ["What your business does", "Who your customers are", "What you'll spend the money on", "A registered company"],
    todo: ["Proof that people want it", "SEIS tax relief approval", "A 10-slide pitch deck"],
    note: "Apply for SEIS approval next. Many angel investors ask for it before a call.",
  },
];

export function PlanExamples() {
  const [at, setAt] = useState(0);
  const p = PLANS[at];
  return (
    <div>
      <div className="mb-4 flex flex-wrap justify-center gap-2" role="group" aria-label="Choose an example business">
        {PLANS.map((x, i) => (
          <button key={x.tab} type="button" aria-pressed={i === at} onClick={() => setAt(i)} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${i === at ? "border-ink bg-ink text-white" : "border-ink-100 bg-white text-ink-600 hover:border-ink-300"}`}>{x.tab}</button>
        ))}
      </div>
      <div className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-lift" aria-live="polite">
        <div className="flex items-center gap-2 border-b border-ink-100 bg-paper px-4 py-2.5">
          <span className="truncate text-[11px] font-medium text-ink-400">Your funding plan · {p.name}</span>
          <span className="ml-auto rounded-full bg-ink-50 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-400">Example</span>
        </div>
        <div key={at} className="grid md:grid-cols-[1.25fr_1fr]">
          <div className="p-6 sm:p-8">
            <p className="text-xs font-medium text-ink-400">{p.line}</p>
            <p className="mt-5 text-[13px] font-medium text-mint-700">Go for this funding first</p>
            <h3 className="mt-1 font-display text-2xl font-semibold leading-tight tracking-tight sm:text-[28px]">{p.first}</h3>
            <ul className="mt-5 space-y-3 text-[14px] leading-relaxed text-ink-600">
              {p.why.map((w) => <li key={w} className="flex gap-2.5"><Tick />{w}</li>)}
            </ul>
            <div className="mt-6 space-y-2 rounded-xl bg-paper p-4 text-[13px] leading-relaxed text-ink-600">
              <p><span className="font-medium text-ink">Also try:</span> {p.also}</p>
              <p><span className="font-medium text-ink">Leave for later:</span> {p.later}</p>
            </div>
          </div>
          <div className="border-t border-ink-100 bg-paper/60 p-6 sm:p-8 md:border-l md:border-t-0">
            <div className="flex items-baseline justify-between">
              <p className="text-[13px] font-medium text-ink">What funders check</p>
              <p className="font-display text-2xl font-semibold"><CountUp to={p.done.length} duration={700} start /><span className="text-ink-300">/{p.done.length + p.todo.length}</span></p>
            </div>
            <ul className="mt-5 space-y-2.5 text-[13px]">
              {p.done.map((t) => <li key={t} className="flex items-center gap-2.5 text-ink-600"><Tick />{t}</li>)}
              {p.todo.map((t) => <li key={t} className="flex items-center gap-2.5 font-medium text-ink"><span className="h-4 w-4 shrink-0 rounded-full border-[1.5px] border-dashed border-ink-300" />{t}</li>)}
            </ul>
          </div>
        </div>
      </div>
      <PartnerNote key={`n${at}`} className="mx-auto mt-5 max-w-xl" animate={false}>{p.note}</PartnerNote>
    </div>
  );
}

function Tick() {
  return (
    <svg viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-mint" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}
