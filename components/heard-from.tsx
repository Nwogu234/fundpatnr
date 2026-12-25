"use client";

import { useEffect, useState } from "react";
import { HEARD, type Heard } from "@/lib/origins";

/** One optional question, asked once, on the founder's home page. */
export function HeardFrom() {
  const [state, setState] = useState<"hidden" | "ask" | "thanks">("hidden");

  useEffect(() => {
    fetch("/api/heard", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { ask: false }))
      .then((d: { ask: boolean }) => d.ask && setState("ask"))
      .catch(() => {});
  }, []);

  const answer = (a: Heard | "skipped") => {
    setState(a === "skipped" ? "hidden" : "thanks");
    void fetch("/api/heard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answer: a }) }).catch(() => {});
  };

  if (state === "hidden") return null;
  if (state === "thanks") return <p className="mt-10 text-sm text-ink-600" role="status">Thank you. That helps me reach more founders like you.</p>;
  return (
    <section className="card mt-10 p-5" aria-labelledby="heard">
      <div className="flex items-start justify-between gap-4">
        <h2 id="heard" className="font-display text-lg font-semibold">How did you hear about FundPatnr?</h2>
        <button className="btn-link shrink-0" onClick={() => answer("skipped")}>Skip</button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {(Object.keys(HEARD) as Heard[]).map((k) => (
          <button key={k} className="btn-ghost !px-3.5 !py-2 text-[13px]" onClick={() => answer(k)}>{HEARD[k]}</button>
        ))}
      </div>
    </section>
  );
}
