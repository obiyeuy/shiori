import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { runtimeConfigFromEnv } from '$lib/server/config.js';
import { audit } from '$lib/server/audit/events.js';
export const POST: RequestHandler = async ({ cookies, locals, url }) => {
  if (locals.owner) audit('session.logged-out', { sessionId: locals.owner.sessionId }, locals.owner.userId);
  cookies.delete(runtimeConfigFromEnv().sessionCookieName, { path: '/', secure: url.protocol === 'https:' });
  throw redirect(303, '/login');
};
