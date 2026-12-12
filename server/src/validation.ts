import type { Context } from 'hono';
import type { z } from 'zod';

export async function parseBody<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S> | null> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return null;
  }
  const result = schema.safeParse(raw);
  return result.success ? result.data : null;
}
