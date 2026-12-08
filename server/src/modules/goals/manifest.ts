import type { ServerModule } from '../types';
import routes from './routes';

const manifest: ServerModule = {
  id: 'goals',
  name: 'Цели',
  routes,
};

export default manifest;
