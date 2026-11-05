export const serviceStatuses = {
  unchecked: { label: '未检查', tone: 'neutral' },
  available: { label: '可用', tone: 'success' },
  maintenance: { label: '维护中', tone: 'warning' },
  unavailable: { label: '不可用', tone: 'error' }
} as const;

export function serviceStatus(value: string) {
  return serviceStatuses[value as keyof typeof serviceStatuses] ?? serviceStatuses.unchecked;
}
