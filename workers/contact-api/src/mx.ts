/**
 * Does the domain after the @ accept email at all?
 * Asks Cloudflare's public DNS-over-HTTPS resolver for MX records, and
 * falls back to an A record (mail servers do the same, RFC 5321 §5.1).
 * It can't tell whether one particular mailbox exists: no service can,
 * reliably, because large providers hide that on purpose.
 *
 * Fails open: if the lookup itself breaks, the message is let through,
 * because losing a real message is worse than receiving one bad one.
 */

const DOH = "https://cloudflare-dns.com/dns-query";

type Answer = "yes" | "no" | "unknown";

async function lookup(name: string, type: "MX" | "A"): Promise<{ status: number; count: number } | null> {
  try {
    const res = await fetch(`${DOH}?name=${encodeURIComponent(name)}&type=${type}`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const out = (await res.json()) as { Status: number; Answer?: { type: number; data: string }[] };
    const wanted = type === "MX" ? 15 : 1;
    // An MX of "." (RFC 7505 "null MX") means: this domain takes no mail.
    const answers = (out.Answer ?? []).filter((a) => a.type === wanted && !/^0 \.$/.test(a.data.trim()));
    return { status: out.Status, count: answers.length };
  } catch {
    return null;
  }
}

export async function domainAcceptsMail(email: string): Promise<Answer> {
  const domain = email.split("@")[1];
  if (!domain) return "no";
  const mx = await lookup(domain, "MX");
  if (!mx) return "unknown";
  if (mx.status === 3) return "no"; // NXDOMAIN: the domain doesn't exist
  if (mx.count > 0) return "yes";
  const a = await lookup(domain, "A");
  if (!a) return "unknown";
  return a.count > 0 ? "yes" : "no";
}
