/**
 * Cloudflare Turnstile: server-side token check ("Siteverify").
 * The widget in the browser only produces a token. Without this call the
 * widget protects nothing.
 * Docs: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 */

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface TurnstileResult {
  ok: boolean;
  codes: string[]; // Cloudflare's error codes, for the logs
}

export async function verifyTurnstile(
  token: string,
  secret: string,
  ip: string | null,
  expectedHostname: string | null, // null = don't check (local dummy keys)
): Promise<TurnstileResult> {
  if (!token || token.length > 2048) return { ok: false, codes: ["missing-input-response"] };

  const body = new FormData();
  body.append("secret", secret);
  body.append("response", token);
  if (ip) body.append("remoteip", ip);

  let res: Response;
  try {
    res = await fetch(SITEVERIFY, { method: "POST", body, signal: AbortSignal.timeout(8000) });
  } catch {
    return { ok: false, codes: ["siteverify-unreachable"] };
  }
  if (!res.ok) return { ok: false, codes: [`siteverify-http-${res.status}`] };

  const out = (await res.json()) as { success?: boolean; hostname?: string; "error-codes"?: string[] };
  const codes = out["error-codes"] ?? [];
  if (!out.success) return { ok: false, codes };
  // A token is tied to the site it was solved on. A token from the test
  // site must not unlock the production path, and the other way round.
  if (expectedHostname && out.hostname !== expectedHostname) {
    return { ok: false, codes: [`hostname-mismatch:${out.hostname ?? "none"}`] };
  }
  return { ok: true, codes };
}
