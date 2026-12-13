import { metadataRequest } from '$lib/server/document-metadata/http';
import type { RequestHandler } from './$types';
export const POST: RequestHandler = ({ request, getClientAddress }) => {
  let ip: string | undefined;
  try {
    ip = getClientAddress();
  } catch {
    ip = undefined;
  }
  return metadataRequest(request, 'analyze', ip);
};
