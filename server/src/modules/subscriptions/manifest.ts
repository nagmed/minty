import type { ServerModule } from '../types';
import routes from './routes';

const manifest: ServerModule = {
  id: 'subscriptions',
  name: 'Подписки',
  routes,
};

export default manifest;
