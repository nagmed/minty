import { lazy } from 'react';
import type { ModuleManifest } from '../../core/types';

const manifest: ModuleManifest = {
  id: 'stats',
  title: 'Статистика',
  tabs: [
    {
      id: 'stats',
      title: 'Статистика',
      icon: '📊',
      order: 40,
      component: lazy(() => import('./screens/StatsScreen')),
    },
  ],
};

export default manifest;
