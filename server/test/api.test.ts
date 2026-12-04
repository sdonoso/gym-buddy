import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

let app: ReturnType<typeof createApp>;
let presenceCalls: number[];

beforeEach(() => {
  presenceCalls = [];
  app = createApp(openDb(':memory:'), {
    presenceChanged: (u) => presenceCalls.push(u),
    membershipChanged: () => {},
  });
});

async function user(username: string) {
  const res = await request(app).post('/api/auth/register').send({ username, password: 'secret123' });
  expect(res.status).toBe(201);
  const token = res.body.token as string;
  const as = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string, body?: object) =>
    request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);
  return { id: res.body.user.id as number, as };
}

const legDay = {
  name: 'PPL',
  days: [
    {
      name: 'Day 1 – Legs',
      exercises: [
        { name: 'Squat', machine: 'Rack 2', sets: 2, repsMin: 8, repsMax: 8, targetWeight: 60, restSeconds: 90 },
        {
          name: 'Leg press',
          machine: 'Leg press #1',
          sets: 3,
          repsMin: 12,
          repsMax: 12,
          targetWeight: 120,
          restSeconds: 60,
        },
      ],
    },
    { name: 'Day 2 – Full body', exercises: [] },
  ],
};

describe('auth', () => {
  it('registers, logs in and rejects bad passwords', async () => {
    await user('ana');
    expect((await request(app).post('/api/auth/login').send({ username: 'ANA', password: 'secret123' })).status).toBe(
      200,
    );
    expect((await request(app).post('/api/auth/login').send({ username: 'ana', password: 'nope123' })).status).toBe(
      401,
    );
    expect((await request(app).get('/api/routines')).status).toBe(401);
  });

  it('returns a stable error code next to the message', async () => {
    await user('ana');
    const res = await request(app).post('/api/auth/register').send({ username: 'ana', password: 'secret123' });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'Username already taken', code: 'username_taken' });
  });

  it('stores the app language per user', async () => {
    const ana = await user('ana');
    expect((await ana.as('get', '/api/auth/me')).body.user.language).toBeNull();
    const res = await ana.as('patch', '/api/auth/me', { language: 'es', displayName: 'Ana M' });
    expect(res.body.user).toMatchObject({ language: 'es', displayName: 'Ana M' });
    expect(res.body.token).toBeTruthy();
    expect((await ana.as('get', '/api/auth/me')).body.user.language).toBe('es');
    expect((await ana.as('patch', '/api/auth/me', { language: 'fr' })).body.code).toBe('invalid_input');
    expect((await ana.as('patch', '/api/auth/me', { language: null })).body.user.language).toBeNull();
  });
});

describe('routines', () => {
  it('creates and edits a routine keeping ids stable', async () => {
    const ana = await user('ana');
    const created = await ana.as('post', '/api/routines', legDay);
    expect(created.status).toBe(201);
    expect(created.body.days).toHaveLength(2);
    const squatId = created.body.days[0].exercises[0].id;

    const edited = structuredClone(created.body);
    edited.days[0].exercises[0].targetWeight = 70;
    edited.days.pop();
    const put = await ana.as('put', `/api/routines/${created.body.id}`, edited);
    expect(put.status).toBe(200);
    expect(put.body.days).toHaveLength(1);
    expect(put.body.days[0].exercises[0]).toMatchObject({ id: squatId, targetWeight: 70 });
  });

  it('hides private routines from other users', async () => {
    const ana = await user('ana');
    const bob = await user('bob');
    const r = await ana.as('post', '/api/routines', legDay);
    expect((await bob.as('get', `/api/routines/${r.body.id}`)).status).toBe(404);
  });
});

describe('workout flow', () => {
  it('logs sets, records rest, finishes and shows history with previous values', async () => {
    const ana = await user('ana');
    const r = (await ana.as('post', '/api/routines', legDay)).body;
    const day = r.days[0];

    const s = await ana.as('post', '/api/sessions', { routineId: r.id, dayId: day.id });
    expect(s.status).toBe(201);
    expect(s.body.exercises).toHaveLength(2);
    expect((await ana.as('post', '/api/sessions', { routineId: r.id, dayId: day.id })).status).toBe(409);

    const squat = s.body.exercises[0];
    const afterSet = await ana.as('post', `/api/sessions/${s.body.id}/sets`, {
      sessionExerciseId: squat.id,
      reps: 8,
      weight: 60,
    });
    expect(afterSet.status).toBe(201);
    expect(afterSet.body.restEndsAt).not.toBeNull();

    const afterRest = await ana.as('post', `/api/sessions/${s.body.id}/rest/end`);
    expect(afterRest.body.restEndsAt).toBeNull();
    expect(afterRest.body.exercises[0].sets[0].restSeconds).toBeTypeOf('number');

    await ana.as('post', `/api/sessions/${s.body.id}/sets`, { sessionExerciseId: squat.id, reps: 7, weight: 62.5 });
    expect((await ana.as('get', '/api/sessions/active')).body.id).toBe(s.body.id);

    const fin = await ana.as('post', `/api/sessions/${s.body.id}/finish`);
    expect(fin.body.finishedAt).not.toBeNull();
    expect((await ana.as('get', '/api/sessions/active')).body).toBeNull();

    const hist = await ana.as('get', '/api/sessions');
    expect(hist.body[0]).toMatchObject({ setCount: 2, exerciseCount: 1, volume: 8 * 60 + 7 * 62.5 });

    // Next workout shows what was lifted last time.
    const s2 = await ana.as('post', '/api/sessions', { routineId: r.id, dayId: day.id });
    expect(s2.body.exercises[0].previous).toEqual([
      { reps: 8, weight: 60 },
      { reps: 7, weight: 62.5 },
    ]);
    expect(presenceCalls.length).toBeGreaterThan(0);
  });
});

describe('swap an exercise for one workout', () => {
  it('renames it in the workout only, picks up my last weight, and refuses once sets are logged', async () => {
    const ana = await user('ana');
    const r = (await ana.as('post', '/api/routines', legDay)).body;
    const day = r.days[0];

    // A past workout with hack squat, to take the weight from.
    let s = (await ana.as('post', '/api/sessions', { routineId: r.id, dayId: day.id })).body;
    let [squat, press] = s.exercises;
    let swap = await ana.as('patch', `/api/sessions/${s.id}/exercises/${squat.id}`, { name: 'Hack squat' });
    expect(swap.status).toBe(200);
    expect(swap.body.exercises[0]).toMatchObject({ name: 'Hack squat', machine: '', targetWeight: 0, notes: '' });
    await ana.as('post', `/api/sessions/${s.id}/sets`, { sessionExerciseId: squat.id, reps: 10, weight: 80 });
    await ana.as('post', `/api/sessions/${s.id}/finish`);

    // The routine itself is unchanged.
    expect((await ana.as('get', `/api/routines/${r.id}`)).body.days[0].exercises[0].name).toBe('Squat');

    s = (await ana.as('post', '/api/sessions', { routineId: r.id, dayId: day.id })).body;
    [squat, press] = s.exercises;
    swap = await ana.as('patch', `/api/sessions/${s.id}/exercises/${squat.id}`, {
      name: 'hack squat',
      machine: 'Hack #2',
    });
    expect(swap.body.exercises[0]).toMatchObject({ name: 'hack squat', machine: 'Hack #2', targetWeight: 80 });
    expect(swap.body.exercises[0].previous).toEqual([{ reps: 10, weight: 80 }]);

    await ana.as('post', `/api/sessions/${s.id}/sets`, { sessionExerciseId: press.id, reps: 12, weight: 120 });
    const late = await ana.as('patch', `/api/sessions/${s.id}/exercises/${press.id}`, { name: 'Lunges' });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe('exercise_has_sets');
  });
});

describe('crews & sharing', () => {
  it('shares a routine with a crew and exposes live presence', async () => {
    const ana = await user('ana');
    const bob = await user('bob');
    const crew = (await ana.as('post', '/api/crews', { name: 'Morning lifters' })).body;
    expect(crew.inviteCode).toMatch(/^[A-Z0-9]{6}$/);

    const joined = await bob.as('post', '/api/crews/join', { code: crew.inviteCode.toLowerCase() });
    expect(joined.body.members).toHaveLength(2);

    // Bob can't share to a crew he isn't in.
    const other = (await ana.as('post', '/api/crews', { name: 'Solo' })).body;
    expect((await bob.as('post', '/api/routines', { ...legDay, crewId: other.id })).status).toBe(403);

    const r = (await ana.as('post', '/api/routines', { ...legDay, crewId: crew.id })).body;
    const bobList = (await bob.as('get', '/api/routines')).body;
    expect(bobList.find((x: any) => x.id === r.id)).toMatchObject({ isOwner: false, ownerName: 'ana' });
    expect((await bob.as('put', `/api/routines/${r.id}`, legDay)).status).toBe(403);
    const copy = await bob.as('post', `/api/routines/${r.id}/copy`);
    expect(copy.body.isOwner).toBe(true);

    // Ana trains; Bob sees which machine she's on.
    const s = (await ana.as('post', '/api/sessions', { routineId: r.id, dayId: r.days[0].id })).body;
    await ana.as('patch', `/api/sessions/${s.id}`, { currentExerciseId: s.exercises[1].id });
    await ana.as('post', `/api/sessions/${s.id}/sets`, { sessionExerciseId: s.exercises[1].id, reps: 12, weight: 120 });
    const presence = (await bob.as('get', '/api/crews/presence')).body;
    expect(presence).toHaveLength(1);
    expect(presence[0]).toMatchObject({
      displayName: 'ana',
      dayName: 'Day 1 – Legs',
      exercise: { name: 'Leg press', machine: 'Leg press #1', setsDone: 1, setsTotal: 3 },
    });

    // Bob can start a workout from Ana's shared routine.
    expect((await bob.as('post', '/api/sessions', { routineId: r.id, dayId: r.days[0].id })).status).toBe(201);

    // Leaving the crew removes access.
    await bob.as('delete', `/api/crews/${crew.id}/members/me`);
    expect((await bob.as('get', `/api/routines/${r.id}`)).status).toBe(404);
  });
});

describe('progress & editing history', () => {
  it('returns per-workout progress and allows fixing a finished workout', async () => {
    const ana = await user('ana');
    const r = (await ana.as('post', '/api/routines', legDay)).body;
    for (const w of [60, 65]) {
      const s = (await ana.as('post', '/api/sessions', { routineId: r.id, dayId: r.days[0].id })).body;
      await ana.as('post', `/api/sessions/${s.id}/sets`, { sessionExerciseId: s.exercises[0].id, reps: 8, weight: w });
      await ana.as('post', `/api/sessions/${s.id}/sets`, {
        sessionExerciseId: s.exercises[0].id,
        reps: 10,
        weight: w - 5,
      });
      await ana.as('post', `/api/sessions/${s.id}/finish`);
    }
    const list = (await ana.as('get', '/api/exercises')).body;
    expect(list).toEqual([expect.objectContaining({ name: 'Squat', sessions: 2, bestWeight: 65 })]);

    const prog = (await ana.as('get', '/api/exercises/progress?name=squat')).body;
    expect(prog).toHaveLength(2);
    expect(prog[1]).toMatchObject({ topWeight: 65, topReps: 8, volume: 8 * 65 + 10 * 60, totalReps: 18 });
    expect(prog[1].est1RM).toBeCloseTo(65 * (1 + 8 / 30), 0);

    // Fix a typo in the finished workout.
    const setId = (await ana.as('get', `/api/sessions/${prog[1].sessionId}`)).body.exercises[0].sets[0].id;
    const fixed = await ana.as('patch', `/api/sets/${setId}`, { weight: 67.5 });
    expect(fixed.body.exercises[0].sets[0].weight).toBe(67.5);

    // Another user can't touch it.
    const bob = await user('bob');
    expect((await bob.as('patch', `/api/sets/${setId}`, { weight: 1 })).status).toBe(404);
  });
});

describe('push subscriptions', () => {
  it('stores and removes a subscription for the current user', async () => {
    const ana = await user('ana');
    const sub = { endpoint: 'https://push.example.test/abc', keys: { p256dh: 'key', auth: 'auth' } };
    expect((await ana.as('post', '/api/push/subscribe', sub)).status).toBe(201);
    expect((await ana.as('post', '/api/push/subscribe', sub)).status).toBe(201); // idempotent
    expect((await ana.as('post', '/api/push/subscribe', { endpoint: 'nope' })).status).toBe(400);
    expect((await ana.as('post', '/api/push/unsubscribe', { endpoint: sub.endpoint })).status).toBe(204);
  });
});

describe('train together (join a partner workout)', () => {
  it('links workouts with different routines, both ways, and unlinks without ending them', async () => {
    const ana = await user('ana');
    const bob = await user('bob');
    const cid = await user('cid');
    const crew = (await ana.as('post', '/api/crews', { name: 'Gym' })).body;
    await bob.as('post', '/api/crews/join', { code: crew.inviteCode });
    await cid.as('post', '/api/crews/join', { code: crew.inviteCode });
    const anaR = (await ana.as('post', '/api/routines', legDay)).body;
    const bobR = (await bob.as('post', '/api/routines', { ...legDay, name: 'Bob plan' })).body;
    const cidR = (await cid.as('post', '/api/routines', legDay)).body;

    // Ana trains; Bob starts HIS routine together with her.
    const a = (await ana.as('post', '/api/sessions', { routineId: anaR.id, dayId: anaR.days[0].id })).body;
    const b = (
      await bob.as('post', '/api/sessions', { routineId: bobR.id, dayId: bobR.days[0].id, withSessionId: a.id })
    ).body;
    expect(b).toMatchObject({ routineName: 'Bob plan', joinedFromSessionId: a.id });
    expect(b.with.map((x: any) => x.userId)).toEqual([ana.id]);
    expect((await ana.as('get', `/api/sessions/${a.id}`)).body.with.map((x: any) => x.userId)).toEqual([bob.id]);

    // Cid already trains on his own, then links with Bob: all three end up together.
    const c = (await cid.as('post', '/api/sessions', { routineId: cidR.id, dayId: cidR.days[0].id })).body;
    const linked = await cid.as('post', `/api/sessions/${c.id}/link`, { sessionId: b.id });
    expect(linked.status).toBe(200);
    expect(linked.body.with.map((x: any) => x.userId).sort()).toEqual([ana.id, bob.id].sort());
    expect(linked.body.exercises).toHaveLength(c.exercises.length); // his own exercises, untouched

    // Ana (the root) leaves the group: Bob and Cid stay together, everyone keeps training.
    const left = await ana.as('delete', `/api/sessions/${a.id}/link`);
    expect(left.body.with).toEqual([]);
    expect(left.body.finishedAt).toBeNull();
    expect((await bob.as('get', `/api/sessions/${b.id}`)).body.with.map((x: any) => x.userId)).toEqual([cid.id]);

    // Only crew-mates, only running workouts.
    const eve = await user('eve');
    const eR = (await eve.as('post', '/api/routines', legDay)).body;
    const e = (await eve.as('post', '/api/sessions', { routineId: eR.id, dayId: eR.days[0].id })).body;
    expect((await eve.as('post', `/api/sessions/${e.id}/link`, { sessionId: a.id })).status).toBe(404);
  });

  it('joins a crew-mate workout with my own weights and links presence both ways', async () => {
    const ana = await user('ana');
    const bob = await user('bob');
    const eve = await user('eve'); // not in the crew
    const crew = (await ana.as('post', '/api/crews', { name: 'Gym' })).body;
    await bob.as('post', '/api/crews/join', { code: crew.inviteCode });

    // Bob has done Squat before at 80 kg.
    const bobR = (await bob.as('post', '/api/routines', legDay)).body;
    const old = (await bob.as('post', '/api/sessions', { routineId: bobR.id, dayId: bobR.days[0].id })).body;
    await bob.as('post', `/api/sessions/${old.id}/sets`, {
      sessionExerciseId: old.exercises[0].id,
      reps: 5,
      weight: 80,
    });
    await bob.as('post', `/api/sessions/${old.id}/finish`);

    // Ana trains from a PRIVATE routine and is on Leg press.
    const anaR = (await ana.as('post', '/api/routines', legDay)).body;
    const s = (await ana.as('post', '/api/sessions', { routineId: anaR.id, dayId: anaR.days[0].id })).body;
    await ana.as('patch', `/api/sessions/${s.id}`, { currentExerciseId: s.exercises[1].id });

    expect((await eve.as('post', '/api/sessions/join', { sessionId: s.id })).status).toBe(404);
    expect((await ana.as('post', '/api/sessions/join', { sessionId: s.id })).status).toBe(404); // can't join yourself

    const joined = await bob.as('post', '/api/sessions/join', { sessionId: s.id });
    expect(joined.status).toBe(201);
    expect(joined.body).toMatchObject({ routineId: null, dayName: 'Day 1 – Legs', joinedFromSessionId: s.id });
    expect(joined.body.with).toEqual([{ userId: ana.id, displayName: 'ana' }]);
    expect(joined.body.exercises.map((e: any) => [e.name, e.machine, e.targetWeight])).toEqual([
      ['Squat', 'Rack 2', 80], // Bob's own last weight
      ['Leg press', 'Leg press #1', 120], // never done → Ana's target
    ]);
    // Starts on the exercise Ana is doing now.
    expect(joined.body.currentExerciseId).toBe(joined.body.exercises[1].id);
    expect((await bob.as('post', '/api/sessions/join', { sessionId: s.id })).status).toBe(409);

    const presence = (await ana.as('get', '/api/crews/presence')).body;
    expect(presence.find((p: any) => p.userId === ana.id).with).toEqual([{ userId: bob.id, displayName: 'bob' }]);
    expect(presence.find((p: any) => p.userId === bob.id).with).toEqual([{ userId: ana.id, displayName: 'ana' }]);

    // Ana discards: Bob keeps training, now alone.
    await ana.as('delete', `/api/sessions/${s.id}`);
    const bobNow = (await bob.as('get', '/api/sessions/active')).body;
    expect(bobNow.id).toBe(joined.body.id);
    expect(bobNow.with).toEqual([]);
  });

  it('chains: a third person joining a joiner lands in the same group', async () => {
    const [ana, bob, cam] = [await user('ana'), await user('bob'), await user('cam')];
    const crew = (await ana.as('post', '/api/crews', { name: 'Gym' })).body;
    await bob.as('post', '/api/crews/join', { code: crew.inviteCode });
    await cam.as('post', '/api/crews/join', { code: crew.inviteCode });
    const r = (await ana.as('post', '/api/routines', { ...legDay, crewId: crew.id })).body;
    const a = (await ana.as('post', '/api/sessions', { routineId: r.id, dayId: r.days[0].id })).body;
    const b = (await bob.as('post', '/api/sessions/join', { sessionId: a.id })).body;
    expect(b.routineId).toBe(r.id); // shared routine → link kept
    const c = (await cam.as('post', '/api/sessions/join', { sessionId: b.id })).body;
    expect(c.with.map((w: any) => w.displayName).sort()).toEqual(['ana', 'bob']);
    const aNow = (await ana.as('get', '/api/sessions/active')).body;
    expect(aNow.with.map((w: any) => w.displayName).sort()).toEqual(['bob', 'cam']);
  });
});

describe('workout notes', () => {
  it('can be written after the workout is finished', async () => {
    const ana = await user('ana');
    const r = (await ana.as('post', '/api/routines', legDay)).body;
    const s = (await ana.as('post', '/api/sessions', { routineId: r.id, dayId: r.days[0].id })).body;
    await ana.as('post', `/api/sessions/${s.id}/finish`);
    const res = await ana.as('patch', `/api/sessions/${s.id}`, { notes: 'Felt strong' });
    expect(res.status).toBe(200);
    expect(res.body.notes).toBe('Felt strong');
    expect((await ana.as('patch', `/api/sessions/${s.id}`, { addRestSeconds: 15 })).body.code).toBe('workout_finished');
  });
});

describe('rep ranges, timed exercises and supersets', () => {
  const upper = {
    name: 'Upper',
    days: [
      {
        name: 'Day A',
        exercises: [
          {
            name: 'Incline press',
            sets: 2,
            repsMin: 8,
            repsMax: 12,
            targetWeight: 18,
            restSeconds: 0,
            supersetWithNext: true,
          },
          { name: 'Pulldown', sets: 2, repsMin: 8, repsMax: 12, targetWeight: 55, restSeconds: 120 },
          {
            name: 'Plank',
            sets: 1,
            repsMin: 20,
            repsMax: 30,
            unit: 'seconds',
            targetWeight: 0,
            restSeconds: 60,
            supersetWithNext: true,
          },
        ],
      },
    ],
  };

  it('stores ranges and units, and refuses a max below the min', async () => {
    const ana = await user('ana');
    const r = (await ana.as('post', '/api/routines', upper)).body;
    const [press, , plank] = r.days[0].exercises;
    expect(press).toMatchObject({ repsMin: 8, repsMax: 12, unit: 'reps', supersetWithNext: true });
    // The last exercise of a day cannot link to a next one.
    expect(plank).toMatchObject({ unit: 'seconds', supersetWithNext: false });
    const bad = structuredClone(upper);
    bad.days[0].exercises[0].repsMax = 5;
    expect((await ana.as('post', '/api/routines', bad)).body.code).toBe('invalid_input');
  });

  it('alternates superset exercises and rests only after each round', async () => {
    const ana = await user('ana');
    const r = (await ana.as('post', '/api/routines', upper)).body;
    let s = (await ana.as('post', '/api/sessions', { routineId: r.id, dayId: r.days[0].id })).body;
    const [press, pull, plank] = s.exercises;
    const log = async (ex: { id: number }, reps = 10) =>
      (s = (await ana.as('post', `/api/sessions/${s.id}/sets`, { sessionExerciseId: ex.id, reps, weight: 20 })).body);

    await log(press);
    expect(s.currentExerciseId).toBe(pull.id);
    expect(s.restEndsAt).toBeNull();

    await log(pull);
    expect(s.currentExerciseId).toBe(press.id); // round 2 starts at the first exercise
    expect(Date.parse(s.restEndsAt) - Date.now()).toBeGreaterThan(110_000); // the pulldown's 120s

    await log(press);
    await log(pull);
    expect(s.currentExerciseId).toBe(pull.id); // group done: stays, the app moves on
    expect(s.restEndsAt).not.toBeNull();

    await log(plank, 25);
    const done = (await ana.as('post', `/api/sessions/${s.id}/finish`)).body;
    expect(done.exercises[2]).toMatchObject({ unit: 'seconds', repsMin: 20, repsMax: 30 });
    // Seconds held do not count as volume.
    const history = (await ana.as('get', '/api/sessions')).body;
    expect(history[0].volume).toBe(4 * 10 * 20);
  });
});

describe('invite-only sign-up', () => {
  it('needs a crew code after the first account and joins that crew', async () => {
    const app = createApp(openDb(':memory:'), undefined, undefined, null, { inviteOnly: true, soloCode: 'solo-7x' });
    const reg = (body: object) =>
      request(app)
        .post('/api/auth/register')
        .send({ password: 'secret123', ...body });

    const owner = await reg({ username: 'owner' }); // first account: no code needed
    expect(owner.status).toBe(201);
    const crew = (
      await request(app)
        .post('/api/crews')
        .set('Authorization', `Bearer ${owner.body.token}`)
        .send({ name: 'Morning lifters' })
    ).body;

    expect((await reg({ username: 'bob' })).body.code).toBe('invite_required');
    expect((await reg({ username: 'bob', inviteCode: 'NOPE00' })).body.code).toBe('invite_invalid');

    const bob = await reg({ username: 'bob', inviteCode: crew.inviteCode.toLowerCase() });
    expect(bob.status).toBe(201);
    const crews = await request(app).get('/api/crews').set('Authorization', `Bearer ${bob.body.token}`);
    expect(crews.body[0].name).toBe('Morning lifters');

    // Someone who trains alone: the server's solo code, no crew joined.
    const cam = await reg({ username: 'cam', inviteCode: 'SOLO-7X' });
    expect(cam.status).toBe(201);
    const camCrews = await request(app).get('/api/crews').set('Authorization', `Bearer ${cam.body.token}`);
    expect(camCrews.body).toEqual([]);
  });
});
