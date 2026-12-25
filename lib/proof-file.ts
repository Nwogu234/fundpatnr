import "server-only";
import { inflateRawSync } from "node:zlib";
import type Anthropic from "@anthropic-ai/sdk";

/**
 * Turns an uploaded CV, letter or portfolio into something Claude can read. Files are held in
 * memory for the length of one request and never written anywhere.
 */

export type FileBlock = Anthropic.Beta.BetaContentBlockParam;
export type ReadFile = { block: FileBlock; text?: string } | { error: string };

/** The kind of file is decided by its first bytes, not by its name. */
export function fileToBlock(bytes: Buffer): ReadFile {
  const head = bytes.subarray(0, 12);
  const image = (media_type: "image/png" | "image/jpeg" | "image/webp"): ReadFile => ({ block: { type: "image", source: { type: "base64", media_type, data: bytes.toString("base64") } } });
  if (head.subarray(0, 5).toString("latin1") === "%PDF-") return { block: { type: "document", source: { type: "base64", media_type: "application/pdf", data: bytes.toString("base64") } } };
  if (head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return image("image/png");
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return image("image/jpeg");
  if (head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WEBP") return image("image/webp");
  if (head.subarray(0, 2).toString("latin1") === "PK") {
    const text = docxText(bytes);
    return text ? textBlock(text) : { error: "I can't open that file. Save it as a PDF and try again." };
  }
  if (bytes.includes(0)) return { error: "I can read PDF, Word (.docx), text files and photos. Save it as a PDF and try again." };
  const text = new TextDecoder().decode(bytes).trim();
  return text ? textBlock(text) : { error: "That file is empty." };
}

export function textBlock(text: string): { block: FileBlock; text: string } {
  const t = text.slice(0, 60_000);
  return { block: { type: "text", text: `<document>\n${t}\n</document>` }, text: t };
}

const entities = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** The words in a .docx: finds word/document.xml in the zip and drops the tags. The size cap stops zip bombs. */
export function docxText(zip: Buffer): string | null {
  try {
    const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (end < 0) return null;
    let at = zip.readUInt32LE(end + 16);
    const count = zip.readUInt16LE(end + 10);
    for (let i = 0; i < count; i++) {
      if (zip.readUInt32LE(at) !== 0x02014b50) return null;
      const method = zip.readUInt16LE(at + 10);
      const size = zip.readUInt32LE(at + 20);
      const nameLen = zip.readUInt16LE(at + 28);
      const next = at + 46 + nameLen + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
      if (zip.toString("utf8", at + 46, at + 46 + nameLen) === "word/document.xml") {
        const local = zip.readUInt32LE(at + 42);
        const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
        const raw = zip.subarray(start, start + size);
        const xml = (method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: 8_000_000 })).toString("utf8");
        const text = entities(xml.replace(/<w:tab\b[^>]*>/g, "\t").replace(/<w:br\b[^>]*>|<\/w:p>/g, "\n").replace(/<[^>]+>/g, ""));
        return text.replace(/\n{3,}/g, "\n\n").trim() || null;
      }
      at = next;
    }
    return null;
  } catch {
    return null;
  }
}
