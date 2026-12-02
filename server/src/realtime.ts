import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { DB } from './db.js';
import { verifyToken } from './auth.js';
import { crewIdsOf } from './routes/crews.js';
import { presenceForUser } from './presence.js';
import type { Events } from './util.js';

/**
 * Socket.IO layer. Each socket joins `user:<id>` and `crew:<id>` for each crew.
 * Server pushes `presence` events: { userId, presence | null }.
 */
export function attachRealtime(httpServer: HttpServer, db: DB): Events {
  const io = new Server(httpServer, { cors: { origin: '*' } });

  io.use((socket, next) => {
    const user = verifyToken(String(socket.handshake.auth?.token ?? ''));
    if (!user) return next(new Error('unauthorized'));
    socket.data.user = user;
    next();
  });

  io.on('connection', (socket) => {
    const userId: number = socket.data.user.id;
    socket.join(`user:${userId}`);
    for (const crewId of crewIdsOf(db, userId)) socket.join(`crew:${crewId}`);
  });

  const broadcast = (userId: number) => {
    const rooms = crewIdsOf(db, userId).map((id) => `crew:${id}`);
    rooms.push(`user:${userId}`); // own other devices
    io.to(rooms).emit('presence', { userId, presence: presenceForUser(db, userId) });
  };

  return {
    presenceChanged: broadcast,
    membershipChanged(userId, crewId, joined) {
      const room = `crew:${crewId}`;
      if (joined) io.in(`user:${userId}`).socketsJoin(room);
      else io.in(`user:${userId}`).socketsLeave(room);
      io.to(room).emit('crew:changed', { crewId });
      io.to(`user:${userId}`).emit('crew:changed', { crewId });
      // Let the (new) crew see whether this user is mid-workout.
      io.to(room).emit('presence', { userId, presence: joined ? presenceForUser(db, userId) : null });
    },
  };
}
