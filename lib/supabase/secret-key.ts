export function readSecretKey(): string | undefined {
  return process.env.SUPABASE_SERVICE_ROLE_KEY;
}
