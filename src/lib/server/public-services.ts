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
export function readServices(value: unknown = services) {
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
