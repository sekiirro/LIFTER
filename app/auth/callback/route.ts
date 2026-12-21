import type { NextRequest } from 'next/server';
import { buildRecoveryHandoffResponse } from '../../../lib/auth/recovery-callback';

export async function GET(request: NextRequest) {
  return buildRecoveryHandoffResponse(request.nextUrl);
}
