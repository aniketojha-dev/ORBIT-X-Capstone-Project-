// Primary navigation for the application shell.
export const NAV_SECTIONS = [
  {
    label: 'Workspace',
    items: [
      { label: 'Dashboard', path: '/', icon: 'dashboard', exact: true },
      { label: 'New Analysis', path: '/analysis', icon: 'analysis', exact: true },
      { label: 'History', path: '/history', icon: 'history' },
    ],
  },
  {
    label: 'Library',
    items: [
      { label: 'Saved Areas', path: '/areas', icon: 'saved' },
      { label: 'Reports', path: '/reports', icon: 'reports' },
      { label: 'Datasets', path: '/datasets', icon: 'datasets' },
    ],
  },
  {
    label: 'System',
    items: [
      { label: 'Alerts', path: '/alerts', icon: 'alerts' },
      { label: 'Settings', path: '/settings', icon: 'settings' },
    ],
  },
]
