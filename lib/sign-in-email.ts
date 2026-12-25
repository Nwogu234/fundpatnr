import "server-only";
import { env } from "./server";

/**
 * The sign-in email carries a button and a code. An iPhone opens email links in Safari, which
 * doesn't share its sign-in with the installed app, so the app asks for the code instead.
 * Both use the same one-time token.
 */

/** No letters or digits that look alike. 30 characters, 8 long: about 650 billion codes, valid for an hour. */
const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";

export function newSignInCode(): string {
  let out = "";
  while (out.length < 8) {
    // 240 is the largest multiple of 30 in a byte: skipping the rest keeps every letter equally likely.
    for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 240 && out.length < 8) out += ALPHABET[b % 30];
  }
  return out;
}

export async function sendSignInEmail({ to, code, url }: { to: string; code: string; url: string }) {
  const shown = `${code.slice(0, 4)}-${code.slice(4)}`;
  const link = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const font = "font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
  const html = `<body style="margin:0;background:#F8FAFC;padding:32px 16px;${font};color:#0F172A">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:auto;background:#fff;border:1px solid #E2E8F0;border-radius:16px">
    <tr><td style="padding:32px">
      <p style="margin:0;font-size:22px;font-weight:600">Sign in to FundPatnr</p>
      <p style="margin:12px 0 24px;font-size:15px;line-height:1.5;color:#334155">In a browser? Use the button.</p>
      <a href="${link}" target="_blank" style="display:inline-block;background:#0F172A;color:#fff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 24px;border-radius:999px">Sign in</a>
      <p style="margin:28px 0 8px;font-size:15px;line-height:1.5;color:#334155">In the FundPatnr app on your phone? Type this code there instead:</p>
      <p style="margin:0;font-size:28px;font-weight:600;letter-spacing:3px;font-family:Menlo,Consolas,monospace">${shown}</p>
      <p style="margin:28px 0 0;font-size:13px;line-height:1.5;color:#64748B">The button and the code work once, for one hour. Never share the code: we will never ask you for it. If you didn't ask to sign in, ignore this email.</p>
    </td></tr>
  </table>
</body>`;
  const res = await fetch(`${process.env.RESEND_BASE_URL || "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.emailFrom,
      to,
      subject: `${shown} is your FundPatnr sign-in code`,
      html,
      text: `Sign in to FundPatnr\n\nIn a browser, open this link:\n${url}\n\nIn the FundPatnr app on your phone, type this code: ${shown}\n\nBoth work once, for one hour. If you didn't ask to sign in, ignore this email.\n`,
    }),
  });
  if (!res.ok) throw new Error(`Resend error ${res.status}`);
}
