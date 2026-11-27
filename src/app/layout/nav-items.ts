export interface NavTab {
  path: string;
  label: string;
  /** SVG path (24×24, stroked). */
  iconPath: string;
  center?: boolean;
}

export const NAV_TABS: readonly NavTab[] = [
  {
    path: '/',
    label: 'Digivice',
    iconPath: 'M7 3h10a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM8 7h8v6H8zM9 17h.01M12 17h.01M15 17h.01',
  },
  {
    path: '/dex',
    label: 'Dex',
    iconPath: 'M4 5a2 2 0 0 1 2-2h11l3 3v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 8h8M8 12h8M8 16h5',
  },
  {
    path: '/gate',
    label: 'Gate',
    iconPath: 'M12 2l3 7h7l-5.5 4.5L18.5 21 12 16.5 5.5 21l2-7.5L2 9h7z',
    center: true,
  },
  {
    path: '/roster',
    label: 'Roster',
    iconPath: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M17 3.5a4 4 0 0 1 0 7M22 21v-1a6 6 0 0 0-4-5.6',
  },
  {
    path: '/tamer',
    label: 'Tamer',
    iconPath: 'M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.4l-4.8 2.5.9-5.4L4.2 7.7l5.4-.8z M5 21h14',
  },
];

export interface NavLink {
  path: string;
  label: string;
  icon: string;
}

export const NAV_SECONDARY: readonly NavLink[] = [
  { path: '/play', label: 'Arcade', icon: '🕹️' },
  { path: '/shop', label: 'Nexus Exchange', icon: '💠' },
  { path: '/settings', label: 'Settings', icon: '⚙️' },
];
