import services from '../config/services.json';
import { z } from 'zod';

export const serviceLinksSchema = z.array(
  z.object({
    name: z.string().trim().min(1),
    description: z.string(),
    url: z.url().refine((value) => {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
    })
  })
);
function configuredServices(): unknown {
  const raw = process.env.PUBLIC_SERVICES_JSON?.trim();
  if (!raw) return services;
  try {
    return JSON.parse(raw);
  } catch {
    console.warn('[config] Invalid PUBLIC_SERVICES_JSON; using an empty list');
    return [];
  }
}
export function readServices(value: unknown = configuredServices()) {
  const parsed = serviceLinksSchema.safeParse(value);
  if (!parsed.success) console.warn('[config] Invalid service links; using an empty list');
  return parsed.success ? parsed.data : [];
}
export type PublicService = { public_name: string; public_description: string; public_url: string };
export function getPublicServices(): PublicService[] {
  return readServices().map((service) => ({
    public_name: service.name,
    public_description: service.description,
    public_url: service.url
  }));
}
