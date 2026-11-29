export function readPublishableKey(): string | undefined {
  return process.env.SUPABASE_ANON_KEY;
}
