import { lazy } from 'react';
import type { ModuleManifest } from '../../core/types';

const manifest: ModuleManifest = {
  id: 'goals',
  title: 'Цели',
  tabs: [
    {
      id: 'goals',
      title: 'Цели',
      icon: '🎯',
      order: 30,
      component: lazy(() => import('./screens/GoalsScreen')),
    },
  ],
};

export default manifest;
