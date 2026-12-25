"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PRIVACY } from "@/lib/policy";

/** Tells a signed-in founder, once, that the privacy policy has changed. Stays until they close it. */
export function PolicyNotice() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    fetch("/api/policy", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { tell: false }))
      .then((d: { tell: boolean }) => setShow(d.tell))
      .catch(() => {});
  }, []);

  if (!show) return null;
  const close = () => {
    setShow(false);
    void fetch("/api/policy", { method: "POST" }).catch(() => {});
  };
  return (
    <aside aria-labelledby="policy-changed" className="no-print mx-auto mt-4 max-w-6xl px-5 sm:px-8">
      <div className="card flex flex-wrap items-start gap-x-6 gap-y-3 p-4 text-sm sm:p-5">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="policy-changed" className="font-semibold text-ink">Our privacy policy has changed</h2>
          <p className="mt-1 leading-relaxed text-ink-600">{PRIVACY.changed}</p>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/privacy" target="_blank" className="btn-link">Read the policy</Link>
          <button type="button" className="btn-ghost !px-4 !py-2 text-[13px]" onClick={close}>OK</button>
        </div>
      </div>
    </aside>
  );
}
