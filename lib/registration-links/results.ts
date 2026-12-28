export type RegistrationFailure = {
  status:
    | 'not_permitted'
    | 'invalid_input'
    | 'stale_terms'
    | 'duplicate'
    | 'workspace_full'
    | 'unavailable';
};
export type IssueResult =
  | { status: 'ok'; linkId: string; link: string; expiresAt?: string }
  | RegistrationFailure;
export function mapRegistrationError(error: {
  code?: string;
  message?: string;
}): RegistrationFailure {
  if (error.code === '42501') return { status: 'not_permitted' };
  /* Refused on purpose, so it must never read as "we are not sure it was created". */
  if (error.code === 'P0001' && error.message === 'workspace_full')
    return { status: 'workspace_full' };
  if (error.code === '22023' && error.message === 'stale_terms')
    return { status: 'stale_terms' };
  if (error.code === '22023' && error.message === 'duplicate_request')
    return { status: 'duplicate' };
  if (error.code === '22023' && error.message === 'invalid_input')
    return { status: 'invalid_input' };
  return { status: 'unavailable' };
}
