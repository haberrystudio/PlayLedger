'use server';

import { cookies } from 'next/headers';
import { centerSessionCookie, sessionCookie } from '@/services';
import {
  authJsonHeaders,
  centerAdminRequest,
  extractApiError,
  superAdminRequest,
} from '@/services/http/api-client';

export async function securityRequest(
  platform: boolean,
  body: Record<string, unknown>,
) {
  const token = (await cookies()).get(
    platform ? sessionCookie : centerSessionCookie,
  )?.value;
  if (!token) return { error: 'Sign in again to continue.' };
  const request = platform ? superAdminRequest : centerAdminRequest;
  const result = await request('security', {
    method: 'POST',
    headers: authJsonHeaders(token),
    body: JSON.stringify({
      ...body,
      proof: (await cookies()).get('pl_google_proof')?.value,
    }),
  });
  if (!result.ok) {
    if (result.status === 429) {
      return { error: 'Too many attempts. Wait before trying again.' };
    }
    return {
      error: await extractApiError(
        result,
        'Check your session, password, and verification code.',
      ),
    };
  }
  return await result.json();
}
