/** Remove the bearer fallback only for non-JWT Supabase API keys. */
export function omitApiKeyBearer(
  apiKey: string,
  fetcher: typeof fetch = fetch,
): typeof fetch {
  return (input, init) => {
    const requestHeaders = input instanceof Request ? input.headers : undefined;
    const headers = new Headers(init?.headers ?? requestHeaders);
    const isNonJwtApiKey =
      apiKey.startsWith('sb_publishable_') || apiKey.startsWith('sb_secret_');
    if (isNonJwtApiKey && headers.get('Authorization') === `Bearer ${apiKey}`)
      headers.delete('Authorization');
    return fetcher(input, { ...init, headers });
  };
}
