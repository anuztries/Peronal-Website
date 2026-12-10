/**
 * The notification email, in the site's engineering-drawing style.
 *
 * Email clients are not browsers: Gmail strips <style> in some views,
 * Outlook renders with Word. So this uses the old, reliable recipe:
 * nested tables, inline styles, web-safe font fallbacks, no images,
 * and a plain-text copy for clients that want one.
 */
import type { Submission } from "./validate";

export const TYPE_LABEL: Record<string, string> = {
  project: "Project Inquiry",
  collaboration: "Collaboration Request",
  consulting: "Consulting Services",
  speaking: "Speaking Engagement",
  other: "Other",
};

export interface EmailContext {
  sub: Submission;
  env: "test" | "prod" | "local";
  origin: string; // e.g. https://anujkhatri.com.np
  receivedAt: string; // already formatted
  ref: string; // short id shown on the sheet, e.g. TX-7Q2K
  country: string | null; // from Cloudflare, e.g. "NP"
}

// The site's palette (src/styles/global.css, light theme).
const BLUE = "#1d4ed8";
const RED = "#b91c1c";
const INK = "#161616";
const MUTED = "#5b6270";
const PAPER = "#fbfbfa";
const LINE = "#d5dbe6";
const MONO = "'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,'Courier New',monospace";
const SANS = "Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function envTag(env: EmailContext["env"]): string {
  return env === "prod" ? "" : env === "test" ? "[TEST] " : "[LOCAL] ";
}

export function emailSubject(c: EmailContext): string {
  const s = `${envTag(c.env)}New message: ${c.sub.subject} — ${c.sub.name}`;
  return [...s].length > 180 ? [...s].slice(0, 177).join("") + "…" : s;
}

function replyLink(c: EmailContext): string {
  const subject = /^re:/i.test(c.sub.subject) ? c.sub.subject : `Re: ${c.sub.subject}`;
  return `mailto:${encodeURIComponent(c.sub.email).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}`;
}

function row(label: string, valueHtml: string): string {
  return `<tr>
  <td valign="top" style="padding:11px 14px 11px 0;border-bottom:1px solid ${LINE};width:118px;font-family:${MONO};font-size:10px;letter-spacing:.08em;color:${MUTED};text-transform:uppercase;">${label}</td>
  <td valign="top" style="padding:10px 0;border-bottom:1px solid ${LINE};font-family:${SANS};font-size:15px;line-height:1.45;color:${INK};word-break:break-word;">${valueHtml}</td>
</tr>`;
}

export function renderHtml(c: EmailContext): string {
  const s = c.sub;
  const e = escapeHtml;
  const typeLabel = s.type ? TYPE_LABEL[s.type] : "Not specified";
  const pageUrl = c.origin + (s.page || "/contact");
  const tag = c.env === "prod" ? "" : `<span style="display:inline-block;margin-left:8px;padding:2px 6px;border:1px solid ${RED};color:${RED};font-family:${MONO};font-size:10px;letter-spacing:.1em;">${c.env === "test" ? "TEST SITE" : "LOCAL"}</span>`;
  const message = e(s.message).replace(/\n/g, "<br>");
  const preheader = e([...s.message].slice(0, 110).join("").replace(/\s+/g, " "));

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${e(emailSubject(c))}</title>
</head>
<body style="margin:0;padding:0;background:#e9edf3;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#e9edf3;">
<tr><td align="center" style="padding:28px 12px;">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:620px;background:${PAPER};border:2px solid ${INK};">
  <!-- drawing border, inner frame -->
  <tr><td style="padding:6px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${BLUE};">

    <!-- header strip -->
    <tr><td style="background:${BLUE};padding:10px 18px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="font-family:${MONO};font-size:11px;letter-spacing:.14em;color:#ffffff;">AK-01 · INCOMING TRANSMISSION</td>
        <td align="right" style="font-family:${MONO};font-size:11px;letter-spacing:.14em;color:#dbe4ff;">FORM-001</td>
      </tr></table>
    </td></tr>

    <!-- title -->
    <tr><td style="padding:26px 24px 6px;">
      <div style="font-family:${MONO};font-size:10px;letter-spacing:.16em;color:${MUTED};">TRANSMISSION RECEIVED · ${e(c.ref)}${tag}</div>
      <h1 style="margin:10px 0 6px;font-family:${MONO};font-size:22px;line-height:1.3;font-weight:700;color:${INK};letter-spacing:.02em;">New message from ${e(s.name)}</h1>
      <div style="font-family:${SANS};font-size:14px;color:${MUTED};">Sent through the contact form on your website.</div>
    </td></tr>

    <!-- fields -->
    <tr><td style="padding:14px 24px 4px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${INK};">
        ${row("Callsign / Name", e(s.name))}
        ${row("Return address", `<a href="${e(replyLink(c))}" style="color:${BLUE};text-decoration:none;">${e(s.email)}</a>`)}
        ${row("Subject line", e(s.subject))}
        ${row("Transmission type", e(typeLabel))}
        ${row("Received", e(c.receivedAt))}
      </table>
    </td></tr>

    <!-- message -->
    <tr><td style="padding:18px 24px 6px;">
      <div style="font-family:${MONO};font-size:10px;letter-spacing:.08em;color:${MUTED};padding-bottom:8px;">DATA PAYLOAD / MESSAGE</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px dashed ${BLUE};background:#ffffff;">
        <tr><td style="padding:16px 18px;font-family:${SANS};font-size:15px;line-height:1.6;color:${INK};word-break:break-word;">${message}</td></tr>
      </table>
    </td></tr>

    <!-- reply button -->
    <tr><td style="padding:22px 24px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="background:${BLUE};">
          <a href="${e(replyLink(c))}" style="display:inline-block;padding:13px 22px;font-family:${MONO};font-size:12px;font-weight:600;letter-spacing:.12em;color:#ffffff;text-decoration:none;">REPLY TO TRANSMITTER &rarr;</a>
        </td>
      </tr></table>
      <div style="padding-top:10px;font-family:${SANS};font-size:12px;color:${MUTED};">Or just press Reply: it goes to ${e(s.email)}.</div>
    </td></tr>

    <!-- title block -->
    <tr><td style="padding:22px 24px 24px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${INK};font-family:${MONO};font-size:10px;letter-spacing:.06em;color:${MUTED};">
        <tr>
          <td style="padding:8px 10px;border-right:1px solid ${INK};border-bottom:1px solid ${INK};">SOURCE<br><a href="${e(pageUrl)}" style="color:${INK};text-decoration:none;">${e(pageUrl.replace(/^https?:\/\//, ""))}</a></td>
          <td style="padding:8px 10px;border-bottom:1px solid ${INK};">ORIGIN<br><span style="color:${INK};">${e(c.country ?? "unknown")}</span></td>
        </tr>
        <tr>
          <td style="padding:8px 10px;border-right:1px solid ${INK};">CHECKS<br><span style="color:${INK};">TURNSTILE ✓ · MX ✓ · RATE ✓</span></td>
          <td style="padding:8px 10px;">SHEET<br><span style="color:${INK};">1 OF 1</span></td>
        </tr>
      </table>
    </td></tr>

  </table>
  </td></tr>
</table>

<div style="padding-top:14px;font-family:${MONO};font-size:10px;letter-spacing:.06em;color:${MUTED};">anujkhatri.com.np · automatic notification</div>
</td></tr>
</table>
</body>
</html>`;
}

export function renderText(c: EmailContext): string {
  const s = c.sub;
  return [
    `${envTag(c.env)}NEW MESSAGE FROM YOUR WEBSITE (${c.ref})`,
    "",
    `Name:     ${s.name}`,
    `Email:    ${s.email}`,
    `Subject:  ${s.subject}`,
    `Type:     ${s.type ? TYPE_LABEL[s.type] : "Not specified"}`,
    `Received: ${c.receivedAt}`,
    "",
    "Message:",
    "--------",
    s.message,
    "--------",
    "",
    `Press Reply to answer ${s.email} directly.`,
    `Source: ${c.origin}${s.page || "/contact"}${c.country ? ` · ${c.country}` : ""}`,
  ].join("\n");
}
