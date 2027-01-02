import { NextResponse } from 'next/server';

/** How every coach read answers: never cached; signed out, not yours, not there and failed are told apart. */
export function coachAnswer(got: unknown) {
  const status =
    got === 'signed_out'
      ? 401
      : got === 'denied'
        ? 403
        : got === 'not_found'
          ? 404
          : got === 'invalid_input'
            ? 400
            : got
              ? 200
              : 503;
  return NextResponse.json(status === 200 ? got : null, {
    status,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });
}
export const badQuestion = () =>
  NextResponse.json(null, {
    status: 400,
    headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' },
  });
