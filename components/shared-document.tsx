"use client";

import Link from "next/link";
import { useEffect } from "react";
import { SlideView, SummaryPage } from "@/components/pitch-docs";
import { opensInBrowser, sizeLabel } from "@/lib/documents";
import type { SharedDocument } from "@/lib/documents-db";

/** What someone sees when a founder sends them a link. No sign-in, no menus: the document first. */
export function SharedView({ token, doc }: { token: string; doc: SharedDocument }) {
  useEffect(() => {
    const key = `fp.seen.${token}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* storage unavailable: count it anyway */
    }
    fetch(`/api/share/${token}/view`, { method: "POST" }).catch(() => {});
  }, [token]);

  return (
    <div className="min-h-screen bg-ink-50">
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-12">
        {doc.type === "deck" && (
          <>
            <Title company={doc.company} what="Pitch deck" />
            <div className="space-y-5">
              {doc.slides.map((s, i) => (
                <div key={i} className="overflow-hidden rounded-xl shadow-card">
                  <SlideView slide={s} index={i} total={doc.slides.length} company={doc.company} founderLine={doc.founderLine} design={doc.design} />
                </div>
              ))}
            </div>
          </>
        )}
        {doc.type === "summary" && (
          <div className="overflow-hidden rounded-xl bg-white shadow-card">
            <SummaryPage company={doc.company} summary={doc.summary} intake={doc.intake} design={doc.design} contact={doc.contact} />
          </div>
        )}
        {doc.type === "grant" && (
          <>
            <Title company={doc.company} what="Grant answers" />
            <div className="card divide-y divide-ink-100">
              {doc.answers.map((a, i) => (
                <section key={i} className="p-6">
                  <h2 className="font-display text-lg font-semibold">{a.title}</h2>
                  {a.question && <p className="mt-1 text-sm text-ink-400">{a.question}</p>}
                  <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-ink-600">{a.body}</p>
                </section>
              ))}
            </div>
          </>
        )}
        {doc.type === "file" && (
          <div className="card mx-auto mt-[12vh] max-w-md p-8 text-center">
            <h1 className="break-words font-display text-xl font-semibold tracking-tight">{doc.name}</h1>
            <p className="mt-2 text-sm text-ink-400">{sizeLabel(doc.size)}</p>
            <a className="btn-primary mt-6" href={`/s/${token}/file`} {...(opensInBrowser(doc.mime) ? { target: "_blank", rel: "noreferrer" } : {})}>
              {opensInBrowser(doc.mime) ? "Open" : "Download"}
            </a>
          </div>
        )}
        <p className="mt-10 text-center text-xs text-ink-400">
          Shared privately by the founder with <Link href="/" className="underline underline-offset-2 hover:text-ink">FundPatnr</Link>
        </p>
      </main>
    </div>
  );
}

function Title({ company, what }: { company: string; what: string }) {
  return (
    <div className="mb-6">
      <p className="text-[13px] font-medium text-ink-400">{what}</p>
      <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight">{company}</h1>
    </div>
  );
}
