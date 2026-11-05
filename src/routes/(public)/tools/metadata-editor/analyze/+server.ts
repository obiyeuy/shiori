import { metadataRequest } from '$lib/server/document-metadata/http';
import type { RequestHandler } from './$types';
export const POST: RequestHandler = ({ request }) => metadataRequest(request, 'analyze');
