export type DocumentFormat = 'docx' | 'xlsx' | 'pptx' | 'pdf';
export type MetadataKey =
  | 'title'
  | 'author'
  | 'subject'
  | 'keywords'
  | 'description'
  | 'lastModifiedBy'
  | 'category'
  | 'createdAt'
  | 'modifiedAt'
  | 'company'
  | 'manager'
  | 'application'
  | 'creator'
  | 'producer';
export type MetadataValues = Partial<Record<MetadataKey, string>>;
export const maxDocumentBytes = 50 * 1024 * 1024;
export const metadataFields: { key: MetadataKey; label: string; kind?: 'date' | 'long'; formats?: DocumentFormat[] }[] =
  [
    { key: 'title', label: '标题' },
    { key: 'author', label: '作者' },
    { key: 'subject', label: '主题' },
    { key: 'keywords', label: '关键词' },
    { key: 'description', label: '描述', kind: 'long', formats: ['docx', 'xlsx', 'pptx'] },
    { key: 'lastModifiedBy', label: '最后修改者', formats: ['docx', 'xlsx', 'pptx'] },
    { key: 'category', label: '类别', formats: ['docx', 'xlsx', 'pptx'] },
    { key: 'company', label: '公司', formats: ['docx', 'xlsx', 'pptx'] },
    { key: 'manager', label: '经理 / 负责人', formats: ['docx', 'xlsx', 'pptx'] },
    { key: 'application', label: '生成应用', formats: ['docx', 'xlsx', 'pptx'] },
    { key: 'creator', label: '创建工具', formats: ['pdf'] },
    { key: 'producer', label: '制作程序', formats: ['pdf'] },
    { key: 'createdAt', label: '创建时间', kind: 'date' },
    { key: 'modifiedAt', label: '修改时间', kind: 'date' }
  ];
export function fieldsFor(format: DocumentFormat) {
  return metadataFields.filter((field) => !field.formats || field.formats.includes(format));
}
export function metadataPatch(
  format: DocumentFormat,
  values: MetadataValues,
  original: MetadataValues,
  explicit: MetadataKey[] = []
): MetadataValues {
  return Object.fromEntries(
    fieldsFor(format)
      .filter((field) => explicit.includes(field.key) || (values[field.key] ?? '') !== (original[field.key] ?? ''))
      .map((field) => [field.key, values[field.key] ?? ''])
  );
}
export type MetadataDocument = {
  format: DocumentFormat;
  name: string;
  size: number;
  values: MetadataValues;
  signed: boolean;
};
export const documentMimes: Record<DocumentFormat, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pdf: 'application/pdf'
};
export function localDateInput(value: string) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, -1);
}
