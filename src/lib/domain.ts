export const ALLOWED_EMAIL_BASE_DOMAIN = (
  process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN || "study.iitm.ac.in"
)
  .trim()
  .toLowerCase()
  .replace(/^@/, "")
  .replace(/^\*\./, "");

export const ALLOWED_EMAIL_DISPLAY = `@*.${ALLOWED_EMAIL_BASE_DOMAIN}`;

/**
 * Allows any email at the base domain or any subdomain of it.
 * Example for "study.iitm.ac.in":
 * - user@ds.study.iitm.ac.in  -> allowed
 * - user@es.study.iitm.ac.in  -> allowed
 * - user@study.iitm.ac.in     -> allowed
 * - user@gmail.com            -> blocked
 * - user@evilstudy.iitm.ac.in -> blocked
 */
export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  if (!ALLOWED_EMAIL_BASE_DOMAIN) return true;
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex === -1) return false;
  const domain = normalized.slice(atIndex + 1);
  return (
    domain === ALLOWED_EMAIL_BASE_DOMAIN ||
    domain.endsWith(`.${ALLOWED_EMAIL_BASE_DOMAIN}`)
  );
}
