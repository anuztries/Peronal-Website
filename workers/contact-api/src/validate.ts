/**
 * Server-side validation. The browser checks the same rules for a quick
 * answer, but only these checks count: anyone can skip the browser.
 */

export const LIMITS = {
  name: { min: 1, max: 100 },
  email: { max: 254 },
  subject: { min: 1, max: 150 },
  message: { min: 10, max: 5000 },
} as const;

export const TYPES = ["project", "collaboration", "consulting", "speaking", "other"] as const;
export type ContactType = (typeof TYPES)[number] | "";

export interface Submission {
  name: string;
  email: string;
  subject: string;
  type: ContactType;
  message: string;
  page: string; // path of the page that sent it, e.g. "/zh/contact"
}

export type FieldError = "required" | "too_short" | "too_long" | "invalid";
export type FieldErrors = Partial<Record<keyof Submission, FieldError>>;

// Control characters other than tab and newline. Removed everywhere.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028\u2029\uFEFF]/g;

/** One line of text: control characters removed, spaces collapsed. */
function line(v: unknown): string {
  return typeof v === "string" ? v.replace(CONTROL, "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim() : "";
}

/** Multi-line text: control characters removed, line endings normalised. */
function block(v: unknown): string {
  return typeof v === "string"
    ? v.replace(/\r\n?/g, "\n").replace(CONTROL, "").replace(/\n{4,}/g, "\n\n\n").trim()
    : "";
}

// Deliberately simple: one @, no spaces, a dot in the domain, a 2+ letter
// ending. Stricter patterns reject real addresses; the MX check (mx.ts)
// does the rest.
const EMAIL = /^[^\s@"<>(),;:\\[\]]+@[^\s@"<>(),;:\\[\]]+\.[a-z]{2,}$/i;

export function isEmail(s: string): boolean {
  if (s.length > LIMITS.email.max || !EMAIL.test(s)) return false;
  const [local, domain] = s.split("@");
  return local.length <= 64 && !local.startsWith(".") && !local.endsWith(".") && !s.includes("..") && !domain.startsWith("-");
}

function length(value: string, min: number, max: number): FieldError | undefined {
  // Count characters the way people see them (so 中文 is 2, not bytes).
  const n = [...value].length;
  if (n === 0) return "required";
  if (n < min) return "too_short";
  if (n > max) return "too_long";
}

export function validate(input: Record<string, unknown>): { data: Submission; errors: FieldErrors } {
  const data: Submission = {
    name: line(input.name),
    email: line(input.email).toLowerCase(),
    subject: line(input.subject),
    type: (TYPES as readonly string[]).includes(String(input.type)) ? (input.type as ContactType) : "",
    message: block(input.message),
    page: typeof input.page === "string" && /^\/[\w\-/]{0,60}$/.test(input.page) ? input.page : "",
  };

  const errors: FieldErrors = {};
  const nameErr = length(data.name, LIMITS.name.min, LIMITS.name.max);
  if (nameErr) errors.name = nameErr;
  if (!data.email) errors.email = "required";
  else if (!isEmail(data.email)) errors.email = "invalid";
  const subjectErr = length(data.subject, LIMITS.subject.min, LIMITS.subject.max);
  if (subjectErr) errors.subject = subjectErr;
  const messageErr = length(data.message, LIMITS.message.min, LIMITS.message.max);
  if (messageErr) errors.message = messageErr;
  if (input.type !== undefined && input.type !== "" && !data.type) errors.type = "invalid";

  return { data, errors };
}
