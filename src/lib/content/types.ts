// Shared content kinds. Adding one requires an exhaustive path/label mapping.
export const contentTypes = ['article', 'note', 'moment', 'project', 'tool', 'resource'] as const;
export type ContentType = (typeof contentTypes)[number];
