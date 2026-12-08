import type { ServerModule } from '../types';
import routes from './routes';

const manifest: ServerModule = {
  id: 'stats',
  name: 'Статистика',
  routes,
};

export default manifest;
