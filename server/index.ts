import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import QRCode from 'qrcode';
import { ensureAndLoadCertificates, type LoadedCerts } from './certs.js';
import { discoverLanInterfaces, isAllowedHostIp } from './network.js';
import { RoomManager } from './rooms.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Compiled file lives in dist/server/index.js -> project root is two levels up
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_CLOUD_PROXY = process.env.RENDER === 'true' || process.env.CLOUD_PROXY === 'true';

function getPublicOrigin(req: Request): string {
  const host = req.get('host') || `localhost:${PORT}`;
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = forwardedProto || (IS_CLOUD_PROXY ? 'https' : req.protocol) || 'https';
  return `${proto}://${host}`;
}

async function startServer(): Promise<void> {
  const certs: LoadedCerts | null = IS_CLOUD_PROXY ? null : ensureAndLoadCertificates(PROJECT_ROOT);
  const app = express();
  app.disable('x-powered-by');
  if (IS_CLOUD_PROXY) {
    app.set('trust proxy', 1);
  }

  const roomManager = new RoomManager();

  // Static frontends (100% offline, zero external CDN dependencies)
  app.get('/', (_req: Request, res: Response) => {
    res.sendFile(path.join(PUBLIC_DIR, 'game', 'index.html'));
  });

  app.get('/controller', (_req: Request, res: Response) => {
    res.sendFile(path.join(PUBLIC_DIR, 'controller', 'index.html'));
  });

  app.get('/game', (_req: Request, res: Response) => {
    res.sendFile(path.join(PUBLIC_DIR, 'game', 'index.html'));
  });

  app.use('/game', express.static(path.join(PUBLIC_DIR, 'game'), { redirect: false }));
  app.use('/controller', express.static(path.join(PUBLIC_DIR, 'controller'), { redirect: false }));
  app.use(
    '/vendor/three',
    express.static(path.join(PROJECT_ROOT, 'node_modules', 'three', 'build'), {
      redirect: false,
      maxAge: '1d',
    })
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      activeRooms: roomManager.getActiveRoomCount(),
    });
  });

  app.get('/api/network', (req: Request, res: Response) => {
    if (IS_CLOUD_PROXY) {
      res.json({
        mode: 'cloud',
        port: PORT,
        publicOrigin: getPublicOrigin(req),
        primaryIp: null,
        interfaces: [],
        certMethod: 'cloud-proxy-tls',
        certHosts: [],
      });
      return;
    }

    const discovery = discoverLanInterfaces();
    res.json({
      mode: 'local',
      port: PORT,
      primaryIp: discovery.primaryIp,
      interfaces: discovery.interfaces,
      certMethod: certs?.meta?.method ?? 'existing',
      certHosts: certs?.meta?.hosts ?? [],
    });
  });

  app.get('/api/qr', async (req: Request, res: Response) => {
    const rawRoom = typeof req.query.room === 'string' ? req.query.room.trim().toUpperCase() : '';
    const requestedIp = typeof req.query.ip === 'string' ? req.query.ip.trim() : '';

    if (!rawRoom || !/^[A-Z0-9]{4,12}$/.test(rawRoom)) {
      res.status(400).json({ error: 'Invalid or missing room parameter.' });
      return;
    }

    let controllerUrl = '';
    let chosenIp = 'cloud';

    if (IS_CLOUD_PROXY) {
      controllerUrl = `${getPublicOrigin(req)}/controller?room=${encodeURIComponent(rawRoom)}`;
    } else {
      const discovery = discoverLanInterfaces();
      chosenIp = requestedIp || discovery.primaryIp || '127.0.0.1';

      if (!isAllowedHostIp(chosenIp)) {
        res.status(400).json({ error: `IP "${chosenIp}" does not match any active host interface.` });
        return;
      }

      controllerUrl = `https://${chosenIp}:${PORT}/controller?room=${encodeURIComponent(rawRoom)}`;
    }

    try {
      const svg = await QRCode.toString(controllerUrl, {
        type: 'svg',
        margin: 2,
        width: 280,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0B1220',
          light: '#FFFFFF',
        },
      });

      res.json({
        roomId: rawRoom,
        ip: chosenIp,
        port: PORT,
        url: controllerUrl,
        svg,
      });
    } catch (err) {
      console.error('[QR] Failed to generate QR code:', err);
      res.status(500).json({ error: 'Failed to generate QR code.' });
    }
  });

  const webServer = IS_CLOUD_PROXY
    ? http.createServer(app)
    : https.createServer(
        {
          key: certs!.key,
          cert: certs!.cert,
        },
        app
      );

  const io = new SocketIOServer(webServer, {
    cors: {
      origin: false, // Same-origin HTTPS only
    },
    pingInterval: 2000,
    pingTimeout: 4000,
    transports: ['websocket', 'polling'],
  });

  io.on('connection', (socket) => {
    socket.on('room:host', (ack?: (payload: { ok: boolean; roomId: string }) => void) => {
      const session = roomManager.createRoom(socket.id);
      socket.join(`room:${session.roomId}`);
      socket.emit('room:created', { roomId: session.roomId });
      if (typeof ack === 'function') {
        ack({ ok: true, roomId: session.roomId });
      }
    });

    socket.on(
      'room:join',
      (
        payload: { roomId?: string } | undefined,
        ack?: (res: { ok: boolean; roomId?: string; deviceLabel?: string; message?: string; code?: string }) => void
      ) => {
        const userAgent =
          typeof socket.handshake.headers['user-agent'] === 'string'
            ? socket.handshake.headers['user-agent']
            : '';

        const result = roomManager.joinController(payload?.roomId, socket.id, userAgent);
        if (!result.ok) {
          socket.emit('room:error', { code: result.code, message: result.message });
          if (typeof ack === 'function') {
            ack({ ok: false, code: result.code, message: result.message });
          }
          return;
        }

        if (result.supersededControllerId) {
          const oldSocket = io.sockets.sockets.get(result.supersededControllerId);
          if (oldSocket) {
            oldSocket.emit('room:superseded', {
              message: 'Another controller session took over this room.',
            });
            oldSocket.disconnect(true);
          }
        }

        const { room } = result;
        socket.join(`room:${room.roomId}`);

        const joinedPayload = {
          roomId: room.roomId,
          deviceLabel: room.controllerMeta?.deviceLabel ?? 'Mobile Controller',
          connectedAt: room.controllerMeta?.connectedAt ?? Date.now(),
        };

        socket.emit('room:joined', joinedPayload);
        io.to(room.desktopSocketId).emit('controller:connected', joinedPayload);

        if (typeof ack === 'function') {
          ack({ ok: true, ...joinedPayload });
        }
      }
    );

    socket.on(
      'controller:ping',
      (
        payload: { clientTs?: number; lastRttMs?: number } | undefined,
        ack?: (res: { clientTs: number; serverTs: number }) => void
      ) => {
        const room = roomManager.touchHeartbeat(socket.id);
        if (room && typeof payload?.lastRttMs === 'number' && Number.isFinite(payload.lastRttMs)) {
          io.to(room.desktopSocketId).volatile.emit('ctrl:rtt', {
            rttMs: Math.max(0, Math.round(payload.lastRttMs)),
          });
        }
        const response = {
          clientTs: typeof payload?.clientTs === 'number' ? payload.clientTs : Date.now(),
          serverTs: Date.now(),
        };
        if (typeof ack === 'function') {
          ack(response);
        } else {
          socket.emit('controller:pong', response);
        }
      }
    );

    // 60Hz volatile telemetry relay: [steer, rawSteer, rawDeg, throttle, brake, handbrake, gear, seq]
    socket.on('ctrl:t', (payload: unknown) => {
      if (!Array.isArray(payload) || payload.length < 7) return;
      const room = roomManager.touchHeartbeat(socket.id);
      if (!room) return;

      const steer = Math.max(-1, Math.min(1, Number(payload[0]) || 0));
      const rawSteer = Math.max(-1, Math.min(1, Number(payload[1]) || 0));
      const rawDeg = Math.max(-90, Math.min(90, Number(payload[2]) || 0));
      const throttle = Math.max(0, Math.min(1, Number(payload[3]) || 0));
      const brake = Math.max(0, Math.min(1, Number(payload[4]) || 0));
      const handbrake = payload[5] ? 1 : 0;
      const rawGear = String(payload[6] || '1');
      const gear = ['R', 'N', '1', '2', '3', '4', '5'].includes(rawGear) ? rawGear : '1';
      const seq = Number(payload[7]) || 0;

      io.to(room.desktopSocketId).volatile.emit('ctrl:t', [
        steer,
        rawSteer,
        rawDeg,
        throttle,
        brake,
        handbrake,
        gear,
        seq,
      ]);
    });

    // ~15Hz desktop-to-controller HUD sync: [speedKmh, rpm, gear]
    socket.on('desk:hud', (payload: unknown) => {
      if (!Array.isArray(payload) || payload.length < 3) return;
      const room = roomManager.getRoomByDesktop(socket.id);
      if (!room || !room.controllerSocketId) return;
      io.to(room.controllerSocketId).volatile.emit('ctrl:hud', payload);
    });

    socket.on('disconnect', (reason) => {
      const outcome = roomManager.handleDisconnect(socket.id);
      if (!outcome) return;

      if (outcome.role === 'desktop' && outcome.controllerSocketId) {
        io.to(outcome.controllerSocketId).emit('room:closed', {
          roomId: outcome.roomId,
          message: 'Desktop host closed the session.',
        });
      } else if (outcome.role === 'controller') {
        io.to(outcome.desktopSocketId).emit('controller:disconnected', {
          roomId: outcome.roomId,
          reason,
        });
      }
    });
  });

  webServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[Error] Port ${PORT} is already in use. Close the other process or set PORT=<port>.`);
    } else {
      console.error('[Error] Server error:', err);
    }
    process.exit(1);
  });

  webServer.listen(PORT, HOST, () => {
    if (IS_CLOUD_PROXY) {
      console.log(`LocalWheel Cloud Server listening on http://${HOST}:${PORT} (behind TLS proxy)`);
      return;
    }

    const discovery = discoverLanInterfaces();
    console.log('');
    console.log('======================================================');
    console.log('  LocalWheel HTTPS Server Running');
    console.log('======================================================');
    console.log(`  Desktop Lobby (Local): https://localhost:${PORT}`);
    if (discovery.primaryIp) {
      console.log(`  Desktop Lobby (LAN):   https://${discovery.primaryIp}:${PORT}`);
      console.log(`  Controller Base URL:   https://${discovery.primaryIp}:${PORT}/controller`);
    } else {
      console.log('  [Warn] No active LAN IPv4 adapter detected. Connect to Wi-Fi or Hotspot.');
    }
    console.log(`  TLS Certificate Mode:  ${certs?.meta?.method ?? 'existing'}`);
    console.log('');
    if (discovery.interfaces.length > 0) {
      console.log('  Detected LAN IPv4 Interfaces (by priority):');
      for (const iface of discovery.interfaces) {
        console.log(`    - ${iface.label}`);
      }
    }
    console.log('======================================================');
    console.log('');
  });
}

startServer().catch((err) => {
  console.error('[Fatal] Failed to start LocalWheel server:', err);
  process.exit(1);
});
