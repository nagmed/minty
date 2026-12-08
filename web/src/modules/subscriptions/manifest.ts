import { lazy } from 'react';
import type { ModuleManifest } from '../../core/types';

const manifest: ModuleManifest = {
  id: 'subscriptions',
  title: 'Подписки',
  tabs: [
    {
      id: 'subscriptions',
      title: 'Подписки',
      icon: '🔁',
      order: 10,
      component: lazy(() => import('./screens/SubscriptionsScreen')),
    },
    {
      id: 'calendar',
      title: 'Календарь',
      icon: '🗓',
      order: 20,
      component: lazy(() => import('./screens/CalendarScreen')),
    },
  ],
};

export default manifest;
