/**
 * Social links: the one place to change them. Used by the hero chip,
 * the phone menu, the footer and the contact page.
 */
import { CONTACT_EMAIL } from "./contact";

export type Social = {
  id: "github" | "linkedin" | "email" | "instagram";
  label: string;
  href: string;
  /** Shown on the contact page, without the https:// */
  display: string;
  external: boolean;
};

export const SOCIALS: Social[] = [
  { id: "github", label: "GitHub", href: "https://github.com/anuzdev/", display: "github.com/anuzdev", external: true },
  { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/anujkhatri/", display: "linkedin.com/in/anujkhatri", external: true },
  { id: "email", label: "Email", href: `mailto:${CONTACT_EMAIL}`, display: CONTACT_EMAIL, external: false },
  { id: "instagram", label: "Instagram", href: "https://www.instagram.com/khtry_anuz/", display: "instagram.com/khtry_anuz", external: true },
];

export const social = (id: Social["id"]) => SOCIALS.find((s) => s.id === id)!;
