import type { Routes } from '@angular/router';
import { Home } from './home/home';

export const routes: Routes = [
  { path: '', component: Home, title: 'Rachaí: a conta do bar dividida justo' },
  {
    path: 'mesa/:secret',
    loadComponent: () => import('./bill/bill-page').then((module) => module.BillPage),
    title: 'Mesa | Rachaí',
  },
  {
    path: '**',
    loadComponent: () => import('./shared/not-found').then((module) => module.NotFound),
    title: 'Página não encontrada | Rachaí',
  },
];
