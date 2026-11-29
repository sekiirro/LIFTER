/** Remove Supabase's API-key bearer fallback while preserving real user JWTs. */
export function omitApiKeyBearer(
  apiKey: string,
  fetcher: typeof fetch = fetch,
): typeof fetch {
  return (input, init) => {
    const requestHeaders = input instanceof Request ? input.headers : undefined;
    const headers = new Headers(init?.headers ?? requestHeaders);
    if (headers.get('Authorization') === `Bearer ${apiKey}`)
      headers.delete('Authorization');
    return fetcher(input, { ...init, headers });
  };
}
