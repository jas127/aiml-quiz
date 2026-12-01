/**
 * Ensures NEXT_PUBLIC_SUPABASE_URL is always the bare project origin
 * (e.g. "https://<ref>.supabase.co"), stripping accidental suffixes like
 * "/rest/v1" that users sometimes copy from the Supabase Data API page.
 */
export function getSupabaseUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  if (!raw) return "";
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  }
}

export function getSupabaseAnonKey(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
}
