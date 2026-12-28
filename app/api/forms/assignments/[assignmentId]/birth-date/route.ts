import { NextResponse, type NextRequest } from 'next/server';
import {
  formsPrivateNoStoreHeaders,
  requestUsesHttps,
} from '../../../../../../lib/forms/privacy-contract';
import { createSessionClient } from '../../../../../../lib/supabase/server';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function response(body: unknown, status: number) {
  return NextResponse.json(body, {
    status,
    headers: formsPrivateNoStoreHeaders(),
  });
}

/**
 * The signed-in client gives the birth date their registration does not have. The database decides whose form it is,
 * keeps a date that is already there, and applies the rules of registration.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ assignmentId: string }> },
) {
  if (!requestUsesHttps(request))
    return response({ status: 'unavailable' }, 400);
  const { assignmentId } = await params;
  if (!uuidPattern.test(assignmentId))
    return response({ status: 'not_found' }, 404);
  const client = await createSessionClient();
  if (!client) return response({ status: 'unavailable' }, 503);
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user)
    return response({ status: 'not_found' }, 404);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response({ status: 'invalid' }, 400);
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    Object.keys(body).some((key) => key !== 'date_of_birth') ||
    !('date_of_birth' in body) ||
    typeof body.date_of_birth !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(body.date_of_birth)
  )
    return response({ status: 'invalid' }, 400);

  try {
    const { data, error } = await client.rpc('complete_client_birth_date', {
      p_assignment_id: assignmentId,
      p_date_of_birth: body.date_of_birth,
    });
    const status = (data as { status?: string } | null)?.status;
    if (error || !status) return response({ status: 'unavailable' }, 503);
    return response(
      data,
      status === 'saved' || status === 'kept'
        ? 200
        : status === 'not_found'
          ? 404
          : 400,
    );
  } catch {
    return response({ status: 'unavailable' }, 503);
  }
}
