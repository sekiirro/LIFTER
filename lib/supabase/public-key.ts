export function readPublishableKey(): string | undefined {
  return process.env.PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
}
