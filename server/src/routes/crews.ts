import { Router } from 'express';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import type { DB } from '../db.js';
import { HttpError } from '../auth.js';
import { idParam, parse, type Events } from '../util.js';
import { presenceForUser } from '../presence.js';
import type { CrewRow, MemberRow } from '../rows.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion

export function isCrewMember(db: DB, crewId: number, userId: number) {
  return !!db.prepare('SELECT 1 FROM crew_members WHERE crew_id = ? AND user_id = ?').get(crewId, userId);
}

export function crewIdsOf(db: DB, userId: number): number[] {
  return (db.prepare('SELECT crew_id FROM crew_members WHERE user_id = ?').all(userId) as { crew_id: number }[]).map(
    (r) => r.crew_id,
  );
}

function newCode(db: DB) {
  for (;;) {
    const code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    if (!db.prepare('SELECT 1 FROM crews WHERE invite_code = ?').get(code)) return code;
  }
}

function loadCrew(db: DB, crewId: number, userId: number) {
  if (!isCrewMember(db, crewId, userId)) throw new HttpError(404, 'Crew not found', 'crew_not_found');
  const crew = db.prepare('SELECT * FROM crews WHERE id = ?').get(crewId) as CrewRow;
  const members = db
    .prepare(
      `SELECT u.id, u.display_name, u.username FROM crew_members m JOIN users u ON u.id = m.user_id
       WHERE m.crew_id = ? ORDER BY m.joined_at`,
    )
    .all(crewId) as MemberRow[];
  return {
    id: crew.id,
    name: crew.name,
    inviteCode: crew.invite_code,
    ownerId: crew.owner_id,
    members: members.map((m) => ({ id: m.id, displayName: m.display_name, username: m.username })),
  };
}

export function crewRoutes(db: DB, events: Events) {
  const r = Router();

  r.get('/', (req, res) => {
    res.json(crewIdsOf(db, req.user!.id).map((id) => loadCrew(db, id, req.user!.id)));
  });

  r.post('/', (req, res) => {
    const me = req.user!.id;
    const { name } = parse(z.object({ name: z.string().trim().min(1).max(50) }), req.body);
    const id = db.transaction(() => {
      const id = Number(
        db.prepare('INSERT INTO crews (name, invite_code, owner_id) VALUES (?, ?, ?)').run(name, newCode(db), me)
          .lastInsertRowid,
      );
      db.prepare('INSERT INTO crew_members (crew_id, user_id) VALUES (?, ?)').run(id, me);
      return id;
    })();
    events.membershipChanged(me, id, true);
    res.status(201).json(loadCrew(db, id, me));
  });

  r.post('/join', (req, res) => {
    const me = req.user!.id;
    const { code } = parse(z.object({ code: z.string().trim().toUpperCase().length(6) }), req.body);
    const crew = db.prepare('SELECT id FROM crews WHERE invite_code = ?').get(code) as { id: number } | undefined;
    if (!crew) throw new HttpError(404, 'No crew with that code', 'crew_code_unknown');
    db.prepare('INSERT OR IGNORE INTO crew_members (crew_id, user_id) VALUES (?, ?)').run(crew.id, me);
    events.membershipChanged(me, crew.id, true);
    res.json(loadCrew(db, crew.id, me));
  });

  /** Live status of everyone training in my crews (initial load; updates arrive via socket). */
  r.get('/presence', (req, res) => {
    const me = req.user!.id;
    const users = db
      .prepare(
        `SELECT m2.user_id FROM crew_members m1 JOIN crew_members m2 ON m2.crew_id = m1.crew_id
         WHERE m1.user_id = ?
         UNION SELECT ?`, // always me, even without a crew (the "workout in progress" bar)
      )
      .all(me, me) as { user_id: number }[];
    res.json(users.map((u) => presenceForUser(db, u.user_id)).filter(Boolean));
  });

  r.get('/:id', (req, res) => res.json(loadCrew(db, idParam(req.params.id), req.user!.id)));

  r.delete('/:id/members/me', (req, res) => {
    const me = req.user!.id;
    const crewId = idParam(req.params.id);
    loadCrew(db, crewId, me);
    db.transaction(() => {
      db.prepare('DELETE FROM crew_members WHERE crew_id = ? AND user_id = ?').run(crewId, me);
      // Stop sharing my routines with a crew I left.
      db.prepare('UPDATE routines SET crew_id = NULL WHERE crew_id = ? AND owner_id = ?').run(crewId, me);
      const left = db.prepare('SELECT COUNT(*) AS n FROM crew_members WHERE crew_id = ?').get(crewId) as { n: number };
      if (left.n === 0) db.prepare('DELETE FROM crews WHERE id = ?').run(crewId);
    })();
    events.membershipChanged(me, crewId, false);
    res.status(204).end();
  });

  return r;
}
