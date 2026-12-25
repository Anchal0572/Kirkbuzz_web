import http from 'node:http';
import { Server } from 'socket.io';
import { createApp } from './app';
import { env } from './config/env';

const app = createApp();
const server = http.createServer(app);

export const io = new Server(server, {
  cors: {
    origin: env.clientOrigin,
    methods: ['GET', 'POST'],
  },
});

io.on('connection', (socket) => {
  console.log(`[socket.io] client connected: ${socket.id}`);

  socket.on('disconnect', () => {
    console.log(`[socket.io] client disconnected: ${socket.id}`);
  });
});

server.listen(env.port, () => {
  console.log(`Krikbuzz Live (TS) server running at http://localhost:${env.port}`);
});
