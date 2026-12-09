import type { ServerModule } from '../types';
import routes from './routes';

const manifest: ServerModule = {
  id: 'gamification',
  name: 'Геймификация',
  routes,
};

export default manifest;
