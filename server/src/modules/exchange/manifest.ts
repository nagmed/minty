import type { ServerModule } from '../types';
import routes from './routes';

const manifest: ServerModule = {
  id: 'exchange',
  name: 'Курсы валют',
  routes,
};

export default manifest;
