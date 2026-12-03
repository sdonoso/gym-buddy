import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { DAILY_IMPORTS, type RoutineReader } from '../src/routes/import.js';
import { noopEvents } from '../src/util.js';
import { createPush } from '../src/push.js';

const ex = (over: object = {}) => ({
  name: 'Sentadilla con barra',
  machine: '',
  sets: 4,
  repsMin: 5,
  repsMax: 7,
  unit: 'reps',
  targetWeight: 90,
  restSeconds: 180,
  supersetWithNext: false,
  notes: 'RIR 2',
  ...over,
});

async function setup(reader: RoutineReader | null) {
  const db = openDb(':memory:');
  const app = createApp(db, noopEvents, createPush(db, { enabled: false }), reader);
  const reg = await request(app).post('/api/auth/register').send({ username: 'ana', password: 'secret123' });
  const as = (body: object) =>
    request(app).post('/api/routines/import').set('Authorization', `Bearer ${reg.body.token}`).send(body);
  return { app, as, token: reg.body.token as string };
}

describe('import routine from text', () => {
  it('returns a cleaned, unsaved draft', async () => {
    let seen = '';
    const { app, as, token } = await setup(async (text) => {
      seen = text;
      return {
        name: 'Rutina 🔥 Fuerza',
        days: [
          {
            name: 'Día A 💪 - Pierna',
            exercises: [
              ex(),
              ex({ name: 'Press inclinado', repsMin: 12, repsMax: 8, supersetWithNext: true }),
              ex({
                name: 'Plancha',
                unit: 'seconds',
                repsMin: 20,
                repsMax: 30,
                targetWeight: 0,
                supersetWithNext: true,
              }),
              ex({ name: '   ' }),
            ],
          },
        ],
      };
    });
    const res = await as({ text: 'VIERNES — DÍA A ...' });
    expect(res.status).toBe(200);
    expect(seen).toBe('VIERNES — DÍA A ...');
    expect(res.body.name).toBe('Rutina Fuerza');
    expect(res.body.days[0].name).toBe('Día A - Pierna');
    const [squat, press, plank] = res.body.days[0].exercises;
    expect(squat).toMatchObject({ repsMin: 5, repsMax: 7, targetWeight: 90, notes: 'RIR 2' });
    expect(press).toMatchObject({ repsMin: 8, repsMax: 12, supersetWithNext: true });
    // Blank exercise dropped; the last exercise cannot link to a next one.
    expect(plank).toMatchObject({ unit: 'seconds', supersetWithNext: false });
    expect(res.body.days[0].exercises).toHaveLength(3);
    // Nothing was saved.
    const list = await request(app).get('/api/routines').set('Authorization', `Bearer ${token}`);
    expect(list.body).toEqual([]);
  });

  it('is off without a key, refuses empty results and limits daily use', async () => {
    expect((await (await setup(null)).as({ text: 'x' })).body.code).toBe('import_unavailable');

    const empty = await setup(async () => ({ name: 'x', days: [] }));
    expect((await empty.as({ text: 'hello' })).body.code).toBe('import_empty');

    const ok = await setup(async () => ({ name: 'R', days: [{ name: 'A', exercises: [ex()] }] }));
    for (let i = 0; i < DAILY_IMPORTS; i++) expect((await ok.as({ text: 'x' })).status).toBe(200);
    const over = await ok.as({ text: 'x' });
    expect(over.status).toBe(429);
    expect(over.body.code).toBe('import_limit');
  });

  it('reports a failed AI call without leaking details', async () => {
    const { as } = await setup(async () => {
      throw new Error('network down');
    });
    const res = await as({ text: 'x' });
    expect(res.status).toBe(502);
    expect(res.body.code).toBe('import_failed');
  });
});
