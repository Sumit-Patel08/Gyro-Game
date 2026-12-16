import crypto from 'node:crypto';

export interface ControllerMetadata {
  userAgent: string;
  deviceLabel: string;
  connectedAt: number;
}

export interface RoomSession {
  roomId: string;
  desktopSocketId: string;
  controllerSocketId: string | null;
  controllerMeta: ControllerMetadata | null;
  createdAt: number;
  lastHeartbeatAt: number | null;
}

export type JoinRoomResult =
  | {
      ok: true;
      room: RoomSession;
      supersededControllerId: string | null;
    }
  | {
      ok: false;
      code: 'MISSING_ROOM' | 'ROOM_NOT_FOUND';
      message: string;
    };

export type DisconnectResult =
  | {
      role: 'desktop';
      roomId: string;
      controllerSocketId: string | null;
    }
  | {
      role: 'controller';
      roomId: string;
      desktopSocketId: string;
    }
  | null;

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_ID_LENGTH = 6;

function parseDeviceLabel(userAgent: string): string {
  if (/iPhone/i.test(userAgent)) return 'iPhone (Safari)';
  if (/iPad/i.test(userAgent)) return 'iPad';
  if (/Android/i.test(userAgent)) return 'Android Mobile';
  if (/Macintosh|Mac OS/i.test(userAgent)) return 'macOS Browser';
  if (/Windows/i.test(userAgent)) return 'Windows Browser';
  return 'Mobile Controller';
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomSession>();
  private readonly desktopToRoom = new Map<string, string>();
  private readonly controllerToRoom = new Map<string, string>();

  private generateRoomId(): string {
    for (let attempt = 0; attempt < 16; attempt++) {
      let id = '';
      for (let i = 0; i < ROOM_ID_LENGTH; i++) {
        id += ROOM_ALPHABET[crypto.randomInt(0, ROOM_ALPHABET.length)];
      }
      if (!this.rooms.has(id)) {
        return id;
      }
    }
    return crypto.randomBytes(4).toString('hex').toUpperCase();
  }

  public createRoom(desktopSocketId: string): RoomSession {
    // If this desktop socket already owned a room, tear it down first.
    const existingRoomId = this.desktopToRoom.get(desktopSocketId);
    if (existingRoomId) {
      this.deleteRoom(existingRoomId);
    }

    const roomId = this.generateRoomId();
    const session: RoomSession = {
      roomId,
      desktopSocketId,
      controllerSocketId: null,
      controllerMeta: null,
      createdAt: Date.now(),
      lastHeartbeatAt: null,
    };

    this.rooms.set(roomId, session);
    this.desktopToRoom.set(desktopSocketId, roomId);
    return session;
  }

  public joinController(
    rawRoomId: string | undefined,
    controllerSocketId: string,
    userAgent = ''
  ): JoinRoomResult {
    const roomId = (rawRoomId ?? '').trim().toUpperCase();
    if (!roomId) {
      return {
        ok: false,
        code: 'MISSING_ROOM',
        message: 'No room token provided. Scan the QR code on your desktop screen.',
      };
    }

    const room = this.rooms.get(roomId);
    if (!room) {
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        message: `Room "${roomId}" was not found or the desktop session ended. Refresh desktop and re-scan.`,
      };
    }

    let supersededControllerId: string | null = null;
    if (room.controllerSocketId && room.controllerSocketId !== controllerSocketId) {
      supersededControllerId = room.controllerSocketId;
      this.controllerToRoom.delete(room.controllerSocketId);
    }

    // Detach this controller socket from any previous room if any.
    const previousRoomId = this.controllerToRoom.get(controllerSocketId);
    if (previousRoomId && previousRoomId !== roomId) {
      const prev = this.rooms.get(previousRoomId);
      if (prev && prev.controllerSocketId === controllerSocketId) {
        prev.controllerSocketId = null;
        prev.controllerMeta = null;
      }
    }

    const now = Date.now();
    room.controllerSocketId = controllerSocketId;
    room.controllerMeta = {
      userAgent,
      deviceLabel: parseDeviceLabel(userAgent),
      connectedAt: now,
    };
    room.lastHeartbeatAt = now;

    this.controllerToRoom.set(controllerSocketId, roomId);

    return {
      ok: true,
      room,
      supersededControllerId,
    };
  }

  public touchHeartbeat(controllerSocketId: string): RoomSession | null {
    const roomId = this.controllerToRoom.get(controllerSocketId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    if (!room) return null;
    room.lastHeartbeatAt = Date.now();
    return room;
  }

  public getRoom(roomId: string): RoomSession | null {
    return this.rooms.get(roomId.trim().toUpperCase()) ?? null;
  }

  public getRoomByController(controllerSocketId: string): RoomSession | null {
    const roomId = this.controllerToRoom.get(controllerSocketId);
    return roomId ? (this.rooms.get(roomId) ?? null) : null;
  }

  public getRoomByDesktop(desktopSocketId: string): RoomSession | null {
    const roomId = this.desktopToRoom.get(desktopSocketId);
    return roomId ? (this.rooms.get(roomId) ?? null) : null;
  }

  public handleDisconnect(socketId: string): DisconnectResult {
    const desktopRoomId = this.desktopToRoom.get(socketId);
    if (desktopRoomId) {
      const room = this.rooms.get(desktopRoomId);
      const controllerSocketId = room?.controllerSocketId ?? null;
      this.deleteRoom(desktopRoomId);
      return {
        role: 'desktop',
        roomId: desktopRoomId,
        controllerSocketId,
      };
    }

    const controllerRoomId = this.controllerToRoom.get(socketId);
    if (controllerRoomId) {
      this.controllerToRoom.delete(socketId);
      const room = this.rooms.get(controllerRoomId);
      if (room && room.controllerSocketId === socketId) {
        room.controllerSocketId = null;
        room.controllerMeta = null;
        room.lastHeartbeatAt = null;
        return {
          role: 'controller',
          roomId: controllerRoomId,
          desktopSocketId: room.desktopSocketId,
        };
      }
    }

    return null;
  }

  public getActiveRoomCount(): number {
    return this.rooms.size;
  }

  private deleteRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.desktopToRoom.delete(room.desktopSocketId);
    if (room.controllerSocketId) {
      this.controllerToRoom.delete(room.controllerSocketId);
    }
    this.rooms.delete(roomId);
  }
}
