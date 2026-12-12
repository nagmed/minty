import type { Hono } from 'hono';
import type { AppEnv } from '../types';

export interface ServerModule {
  id: string;
  name: string;
  routes: (app: Hono<AppEnv>) => void;
}
