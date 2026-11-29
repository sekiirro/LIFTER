export function readSecretKey(): string | undefined {
  return process.env.SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
}
