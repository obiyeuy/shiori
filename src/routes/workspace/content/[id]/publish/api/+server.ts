import { json } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { PublicationService } from '$lib/server/publish/service';
import {
  PublicationInputError,
  parsePublicationRequest,
  validateOperationKey,
  publicationError
} from '$lib/server/publish/input';
import { runtimeConfigFromEnv } from '$lib/server/config';
import { requireOwner } from '$lib/server/auth/require-owner';
import type { RequestHandler } from './$types';
function service() {
  return new PublicationService(getDb(), runtimeConfigFromEnv().mediaRoot);
}
function failure(error: unknown) {
  const result = publicationError(error);
  return json({ error: result.error }, { status: result.status });
}
export const GET: RequestHandler = async (event) => {
  requireOwner(event);
  try {
    const key = validateOperationKey(event.url.searchParams.get('key'));
    return json({ result: await service().operationResult(event.params.id, key) });
  } catch (e) {
    return failure(e);
  }
};
export const POST: RequestHandler = async (event) => {
  requireOwner(event);
  try {
    let raw: unknown;
    try {
      raw = await event.request.json();
    } catch {
      throw new PublicationInputError();
    }
    const input = parsePublicationRequest(raw);
    if (input.action === 'withdraw') {
      await service().withdrawPublication(event.params.id, input.options);
      return json({ withdrawn: true });
    }
    if (input.action === 'publish') return json(await service().publishNow(event.params.id, input.options));
    return json(await service().createSchedule(event.params.id, input.options));
  } catch (e) {
    return failure(e);
  }
};
