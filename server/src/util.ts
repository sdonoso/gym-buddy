import { z } from 'zod';
import { HttpError } from './auth.js';

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const msg = result.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    throw new HttpError(400, msg, 'invalid_input');
  }
  return result.data;
}

export const idParam = (v: string) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'Invalid id', 'invalid_id');
  return n;
};

export const nowIso = () => new Date().toISOString();

/** Hook the realtime layer subscribes to; the HTTP layer just announces changes. */
export interface Events {
  /** A user's active workout changed (started, set logged, finished...). */
  presenceChanged(userId: number): void;
  /** A user joined or left a crew. */
  membershipChanged(userId: number, crewId: number, joined: boolean): void;
}

export const noopEvents: Events = {
  presenceChanged: () => {},
  membershipChanged: () => {},
};
