import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Digivice · DigiVerse Arena',
    loadComponent: () => import('./features/digivice/digivice-page').then((m) => m.DigivicePage),
  },
  {
    path: 'welcome',
    title: 'Welcome, Tamer',
    loadComponent: () => import('./features/onboarding/onboarding').then((m) => m.OnboardingPage),
  },
  {
    path: 'dex',
    title: 'DigiDex',
    loadComponent: () => import('./features/dex/dex-page').then((m) => m.DexPage),
  },
  {
    path: 'dex/:id',
    title: 'DigiDex Entry',
    loadComponent: () => import('./features/dex/dex-detail-page').then((m) => m.DexDetailPage),
  },
  {
    path: 'gate',
    title: 'Digital Gate',
    loadComponent: () => import('./features/gate/gate-page').then((m) => m.GatePage),
  },
  {
    path: 'gate/run',
    title: 'Gate Run',
    loadComponent: () => import('./features/gate/run-page').then((m) => m.RunPage),
  },
  {
    path: 'battle',
    title: 'Battle',
    loadComponent: () => import('./features/battle/battle-page').then((m) => m.BattlePage),
  },
  {
    path: 'play',
    title: 'Arcade',
    loadComponent: () => import('./features/play/arcade-page').then((m) => m.ArcadePage),
  },
  {
    path: 'play/:game',
    title: 'Arcade',
    loadComponent: () => import('./features/play/minigame-page').then((m) => m.MinigamePage),
  },
  {
    path: 'roster',
    title: 'Roster',
    loadComponent: () => import('./features/roster/roster-page').then((m) => m.RosterPage),
  },
  {
    path: 'roster/:uid',
    title: 'Partner',
    loadComponent: () => import('./features/roster/partner-page').then((m) => m.PartnerPage),
  },
  {
    path: 'tamer',
    title: 'Tamer',
    loadComponent: () => import('./features/tamer/tamer-page').then((m) => m.TamerPage),
  },
  {
    path: 'shop',
    title: 'Nexus Exchange',
    loadComponent: () => import('./features/tamer/shop-page').then((m) => m.ShopPage),
  },
  {
    path: 'settings',
    title: 'Settings',
    loadComponent: () => import('./features/settings/settings').then((m) => m.SettingsPage),
  },
  // Legacy routes from v1
  { path: 'profile', redirectTo: 'tamer' },
  { path: 'achievements', redirectTo: 'tamer' },
  { path: 'collection', redirectTo: 'roster' },
  { path: 'team-builder', redirectTo: 'roster' },
  { path: 'minigames', redirectTo: 'play' },
  { path: 'compare', redirectTo: 'dex' },
  { path: 'evolution-lab', redirectTo: 'dex' },
  { path: 'fields', redirectTo: 'dex' },
  { path: 'skills', redirectTo: 'dex' },
  { path: 'arena', redirectTo: 'gate' },
  { path: 'arena/battle', redirectTo: 'gate' },
  { path: 'random-battle', redirectTo: 'gate' },
  { path: 'rivals', redirectTo: 'gate' },
  { path: 'tournaments', redirectTo: 'gate' },
  { path: 'expeditions', redirectTo: 'gate' },
  { path: 'skill-forge', redirectTo: 'gate' },
  { path: 'nexus', redirectTo: 'gate' },
  { path: '**', redirectTo: '' },
];
