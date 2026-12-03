import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const sent: { endpoint: string; payload: any }[] = [];
vi.mock('web-push', () => ({
  default: {
    generateVAPIDKeys: () => ({ publicKey: 'pub', privateKey: 'priv' }),
    setVapidDetails: () => {},
    sendNotification: async (sub: { endpoint: string }, payload: string) => {
      sent.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
      return {};
    },
  },
}));

const { openDb } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const { createPush } = await import('../src/push.js');

describe('rest-over push alerts', () => {
  beforeEach(() => {
    sent.length = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    process.env.VAPID_PUBLIC_KEY = 'pub';
    process.env.VAPID_PRIVATE_KEY = 'priv';
  });
  afterEach(() => vi.useRealTimers());

  async function setup() {
    const db = openDb(':memory:');
    const push = createPush(db);
    const app = createApp(db, { presenceChanged: (u) => push.reschedule(u), membershipChanged: () => {} }, push);
    const reg = await request(app).post('/api/auth/register').send({ username: 'ana', password: 'secret123' });
    const as = (m: 'get' | 'post' | 'patch', url: string, body?: object) =>
      request(app)[m](url).set('Authorization', `Bearer ${reg.body.token}`).send(body);
    await as('post', '/api/push/subscribe', {
      endpoint: 'https://push.example.test/1',
      keys: { p256dh: 'k', auth: 'a' },
    });
    const r = (
      await as('post', '/api/routines', {
        name: 'R',
        days: [
          {
            name: 'Legs',
            exercises: [
              { name: 'Squat', machine: 'Rack 2', sets: 3, repsMin: 5, repsMax: 5, targetWeight: 100, restSeconds: 60 },
            ],
          },
        ],
      })
    ).body;
    const s = (await as('post', '/api/sessions', { routineId: r.id, dayId: r.days[0].id })).body;
    return { as, s };
  }

  it('sends one alert when the rest period ends', async () => {
    const { as, s } = await setup();
    await as('post', `/api/sessions/${s.id}/sets`, { sessionExerciseId: s.exercises[0].id, reps: 5, weight: 100 });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(sent).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(sent).toHaveLength(1);
    expect(sent[0].payload).toMatchObject({ type: 'rest-over', title: 'Rest is over', body: 'Next: Squat · set 2/3' });
  });

  it("writes the alert in the user's language", async () => {
    const { as, s } = await setup();
    await as('patch', '/api/auth/me', { language: 'es' });
    await as('post', `/api/sessions/${s.id}/sets`, { sessionExerciseId: s.exercises[0].id, reps: 5, weight: 100 });
    await vi.advanceTimersByTimeAsync(61_000);
    expect(sent[0].payload).toMatchObject({ title: 'Se acabó el descanso', body: 'Sigue: Squat · serie 2/3' });
  });

  it('follows +15s and cancels when rest is skipped', async () => {
    const { as, s } = await setup();
    await as('post', `/api/sessions/${s.id}/sets`, { sessionExerciseId: s.exercises[0].id, reps: 5, weight: 100 });
    await as('patch', `/api/sessions/${s.id}`, { addRestSeconds: 15 });
    await vi.advanceTimersByTimeAsync(61_000);
    expect(sent).toHaveLength(0); // moved to 75s
    await vi.advanceTimersByTimeAsync(15_000);
    expect(sent).toHaveLength(1);

    await as('post', `/api/sessions/${s.id}/sets`, { sessionExerciseId: s.exercises[0].id, reps: 5, weight: 100 });
    await as('post', `/api/sessions/${s.id}/rest/end`);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sent).toHaveLength(1); // skipped → no second alert
  });
});
