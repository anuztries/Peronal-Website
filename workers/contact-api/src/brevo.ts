/**
 * Sending the notification through Brevo's transactional email API.
 * Everything email-provider specific is in this one file, so moving to
 * another provider (Resend, Cloudflare Email Service…) only changes this.
 * Docs: https://developers.brevo.com/reference/sendtransacemail
 */

export interface OutgoingEmail {
  from: { email: string; name: string };
  to: string;
  replyTo: { email: string; name: string };
  subject: string;
  html: string;
  text: string;
  tags: string[];
}

export type SendResult = { ok: true; id: string } | { ok: false; status: number; detail: string };

export async function sendEmail(apiKey: string, mail: OutgoingEmail): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: mail.from,
        to: [{ email: mail.to }],
        replyTo: mail.replyTo,
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text,
        tags: mail.tags,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    return { ok: false, status: 0, detail: `network: ${String(err)}` };
  }
  const body = await res.text();
  if (!res.ok) return { ok: false, status: res.status, detail: body.slice(0, 300) };
  let id = "";
  try {
    id = (JSON.parse(body) as { messageId?: string }).messageId ?? "";
  } catch {
    /* Brevo answered 2xx without JSON: still sent */
  }
  return { ok: true, id };
}
