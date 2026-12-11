/**
 * Who is asking? Cloudflare Access stands in front of this Worker and only
 * lets in people (or service tokens) allowed by its policy. It then adds a
 * signed token (a JWT) to every request in the Cf-Access-Jwt-Assertion
 * header. We check that token ourselves too, so a mistake in the Access
 * settings, or someone reaching the Worker another way (workers.dev), can
 * never expose the inbox. This is "defence in depth": two locks, not one.
 *
 * Docs: https://developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/
 */

export interface AuthEnv {
  ACCESS_TEAM_DOMAIN?: string; // e.g. https://anuj.cloudflareaccess.com
  ACCESS_AUD?: string; // the Access application's "Application Audience (AUD) Tag"
  ALLOWED_EMAILS?: string; // comma-separated; the only people allowed in
  BACKUP_CLIENT_ID?: string; // Access service token client ID used by the home-server backup
  DEV_NO_AUTH?: string; // "1": skip the check, but only on http://localhost
}

export type Who = { kind: "person"; email: string } | { kind: "service"; clientId: string } | { kind: "dev" };

interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}
let certCache: { at: number; team: string; keys: Jwk[] } | null = null;

async function keys(team: string): Promise<Jwk[]> {
  if (certCache && certCache.team === team && Date.now() - certCache.at < 10 * 60_000) return certCache.keys;
  const res = await fetch(`${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`certs ${res.status}`);
  const body = (await res.json()) as { keys: Jwk[] };
  certCache = { at: Date.now(), team, keys: body.keys };
  return body.keys;
}

function b64url(s: string): Uint8Array {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const list = (v?: string) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/** Returns who is asking, or null to refuse. Never throws. */
export async function authenticate(request: Request, env: AuthEnv): Promise<Who | null> {
  const url = new URL(request.url);
  if (env.DEV_NO_AUTH === "1" && (url.hostname === "localhost" || url.hostname === "127.0.0.1") && url.protocol === "http:") {
    return { kind: "dev" };
  }
  const team = env.ACCESS_TEAM_DOMAIN?.replace(/\/+$/, "");
  if (!team || !env.ACCESS_AUD) return null; // not configured: closed, not open

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;
  try {
    const [h, p, s] = token.split(".");
    if (!h || !p || !s) return null;
    const header = JSON.parse(new TextDecoder().decode(b64url(h))) as { alg: string; kid: string };
    if (header.alg !== "RS256") return null;
    const jwk = (await keys(team)).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) return null;

    const claims = JSON.parse(new TextDecoder().decode(b64url(p))) as {
      aud?: string | string[];
      iss?: string;
      exp?: number;
      nbf?: number;
      email?: string;
      common_name?: string;
    };
    const now = Math.floor(Date.now() / 1000);
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(env.ACCESS_AUD)) return null;
    if (claims.iss !== team) return null;
    if (!claims.exp || claims.exp < now - 30) return null;
    if (claims.nbf && claims.nbf > now + 30) return null;

    if (claims.email) {
      const allowed = list(env.ALLOWED_EMAILS);
      // An empty list would let in anyone Access lets in; refuse instead.
      if (!allowed.includes(claims.email.toLowerCase())) return null;
      return { kind: "person", email: claims.email };
    }
    if (claims.common_name && env.BACKUP_CLIENT_ID && claims.common_name === env.BACKUP_CLIENT_ID) {
      return { kind: "service", clientId: claims.common_name };
    }
    return null;
  } catch {
    return null;
  }
}

/** Test hook: forget cached signing keys. */
export function _resetCerts() {
  certCache = null;
}
