export const ALLOWED_EMAIL_DOMAIN = (
  process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN || "ds.study.iitm.ac.in"
)
  .trim()
  .toLowerCase()
  .replace(/^@/, "");

export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  if (!ALLOWED_EMAIL_DOMAIN) return true;
  const normalized = email.trim().toLowerCase();
  return normalized.endsWith(`@${ALLOWED_EMAIL_DOMAIN}`);
}
