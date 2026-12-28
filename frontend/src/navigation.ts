export const destinations = [
  { path: '/home', label: 'خانه' },
  { path: '/files', label: 'فایل‌ها' },
  { path: '/customers', label: 'مشتریان' },
  { path: '/map', label: 'نقشه' },
  { path: '/chat', label: 'گفت‌وگو' },
] as const;
export const quickActions = [
  { path: '/files/new', label: 'افزودن فایل' },
  { path: '/add/customer', label: 'افزودن مشتری' },
  { path: '/add/task', label: 'افزودن کار' },
] as const;
export function initialDestination(isDesktop: boolean) {
  return isDesktop ? '/files' : '/home';
}

export function isFileId(value: string) {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

export function canCreateFile(role?: string) {
  return role === 'consultant' || role === 'agency_manager' || role === 'range_manager';
}

export function availableActions(role?: string) {
  return quickActions.filter(action => action.path !== '/files/new' || canCreateFile(role));
}
