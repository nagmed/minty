import type { User } from '@minty/shared';
import type { Db } from '@minty/shared/schema';

declare global {
  interface Env {
    BOT_TOKEN: string;
    BOT_WEBHOOK_SECRET?: string;
  }
}

export interface AppEnv {
  Bindings: Env;
  Variables: {
    db: Db;
    user: User;
  };
}
