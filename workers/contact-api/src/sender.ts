/**
 * Sender.net: the newsletter list. Everything Sender-specific is in this
 * one file, so moving to another newsletter service only changes this.
 *
 * Docs (API v2, available on every plan including Free):
 *   https://api.sender.net/                          authentication
 *   https://api.sender.net/subscribers/add-subscriber/   POST /v2/subscribers
 *   https://api.sender.net/subscribers/add-group/        POST /v2/subscribers/groups/{groupId}
 *   https://api.sender.net/subscribers/get-subscriber/   GET  /v2/subscribers/{email}
 *
 * The welcome email is NOT sent from here. It is the automation in your
 * Sender account ("subscriber joins group X → send welcome email"), the same
 * one the WordPress form already uses. `trigger_automation: true` tells
 * Sender to run it for subscribers added through the API.
 */

const API = "https://api.sender.net/v2";
const TIMEOUT = 8000;

export type SubscribeOutcome =
  | { ok: true; status: "subscribed" | "already" }
  | { ok: false; reason: "inactive" } // unsubscribed, bounced or reported spam before
  | { ok: false; reason: "auth" | "upstream"; status: number; detail: string };

interface Existing {
  inGroup: boolean;
  active: boolean;
}

function headers(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" };
}

async function call(token: string, method: string, path: string, body?: unknown): Promise<{ status: number; text: string }> {
  try {
    const res = await fetch(API + path, {
      method,
      headers: headers(token),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    return { status: res.status, text: await res.text() };
  } catch (err) {
    return { status: 0, text: `network: ${String(err)}` };
  }
}

/**
 * Is this address already on the list? Returns null when Sender says "not
 * found", and also when the answer can't be read (network, unexpected
 * shape): the create call below is safe either way, so an unreadable answer
 * only costs the "you're already subscribed" message, never the signup.
 */
async function findExisting(token: string, email: string, groupId: string): Promise<Existing | null> {
  const r = await call(token, "GET", `/subscribers/${encodeURIComponent(email)}`);
  if (r.status !== 200) return null;
  try {
    const data = (JSON.parse(r.text) as { data?: Record<string, unknown> }).data;
    if (!data || typeof data !== "object") return null;
    // Sender lists a subscriber's groups as `subscriber_tags`; accept
    // `groups` too in case the field is renamed.
    const groups = (data.subscriber_tags ?? data.groups ?? []) as { id?: unknown }[];
    const inGroup = Array.isArray(groups) && groups.some((g) => String(g?.id) === groupId);
    const status = data.status as { email?: unknown } | string | undefined;
    const emailStatus = typeof status === "string" ? status : status?.email;
    // Unknown status: assume active, Sender will refuse if it isn't.
    const active = emailStatus === undefined || emailStatus === null || String(emailStatus).toLowerCase() === "active";
    return { inGroup, active };
  } catch {
    return null;
  }
}

async function addToGroup(token: string, email: string, groupId: string) {
  return call(token, "POST", `/subscribers/groups/${encodeURIComponent(groupId)}`, {
    subscribers: [email],
    trigger_automation: true,
  });
}

const ok2xx = (s: number) => s >= 200 && s < 300;

export async function subscribe(token: string, groupId: string, email: string, name: string): Promise<SubscribeOutcome> {
  const existing = await findExisting(token, email, groupId);
  if (existing) {
    if (!existing.active) return { ok: false, reason: "inactive" };
    if (existing.inGroup) return { ok: true, status: "already" };
    // On the list (e.g. added by hand) but not in the newsletter group yet.
    const g = await addToGroup(token, email, groupId);
    if (ok2xx(g.status)) return { ok: true, status: "subscribed" };
    return failure(g);
  }

  const created = await call(token, "POST", "/subscribers", {
    email,
    firstname: name,
    groups: [groupId],
    trigger_automation: true,
  });
  if (ok2xx(created.status)) return { ok: true, status: "subscribed" };

  // The lookup missed but the address exists (Sender doesn't document the
  // exact code for this; 400/409/422 are what it can be). Put them in the
  // group instead; Sender never stores the same email twice.
  if ([400, 409, 422].includes(created.status) && /exist|already|taken|duplicate/i.test(created.text)) {
    const g = await addToGroup(token, email, groupId);
    if (ok2xx(g.status)) return { ok: true, status: "subscribed" };
    return failure(g);
  }
  return failure(created);
}

function failure(r: { status: number; text: string }): SubscribeOutcome {
  const reason = r.status === 401 || r.status === 403 ? "auth" : "upstream";
  return { ok: false, reason, status: r.status, detail: r.text.slice(0, 300) };
}
