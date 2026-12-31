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
    label: 'You',
    items: [
      { label: 'Account', path: '/account', icon: 'user' },
      { label: 'About ORBIT-X', path: '/about', icon: 'info' },
    ],
  },
]
