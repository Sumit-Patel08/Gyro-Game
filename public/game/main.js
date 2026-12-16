/* global io */
import { DrivingEngine } from '/game/engine.js';
import { KeyboardController } from '/game/keyboard.js';

const HEARTBEAT_TIMEOUT_MS = 1000;

const gameViewport = document.getElementById('gameViewport');
const lobbyModal = document.getElementById('lobbyModal');
const closeLobbyBtn = document.getElementById('closeLobbyBtn');
const hudQrBtn = document.getElementById('hudQrBtn');
const hudCameraBtn = document.getElementById('hudCameraBtn');
const hudResetBtn = document.getElementById('hudResetBtn');
const hudDebugBtn = document.getElementById('hudDebugBtn');
const failsafeBanner = document.getElementById('failsafeBanner');
const failsafeQrBtn = document.getElementById('failsafeQrBtn');

const interfaceSelect = document.getElementById('interfaceSelect');
const refreshNetBtn = document.getElementById('refreshNetBtn');
const networkHint = document.getElementById('networkHint');
const roomPill = document.getElementById('roomPill');
const controllerUrlText = document.getElementById('controllerUrlText');
const copyUrlBtn = document.getElementById('copyUrlBtn');
const qrContainer = document.getElementById('qrContainer');
const connectionBadge = document.getElementById('connectionBadge');
const connectionBadgeText = document.getElementById('connectionBadgeText');
const hudPingPill = document.getElementById('hudPingPill');
const pairedDevicePanel = document.getElementById('pairedDevicePanel');
const pairedDeviceMeta = document.getElementById('pairedDeviceMeta');
const socketStatusText = document.getElementById('socketStatusText');
const certMethodText = document.getElementById('certMethodText');

const telemetryDebugPanel = document.getElementById('telemetryDebugPanel');
const dbgRateBadge = document.getElementById('dbgRateBadge');
const dbgFpsBadge = document.getElementById('dbgFpsBadge');
const dbgDrawBadge = document.getElementById('dbgDrawBadge');
const dbgSmoothSteer = document.getElementById('dbgSmoothSteer');
const dbgRawSteer = document.getElementById('dbgRawSteer');
const dbgRawDeg = document.getElementById('dbgRawDeg');
const dbgThrottleVal = document.getElementById('dbgThrottleVal');
const dbgBrakeVal = document.getElementById('dbgBrakeVal');
const dbgHandbrakeVal = document.getElementById('dbgHandbrakeVal');
const dbgSurfaceVal = document.getElementById('dbgSurfaceVal');

const hudWheelSvg = document.getElementById('hudWheelSvg');
const hudThrottleBar = document.getElementById('hudThrottleBar');
const hudBrakeBar = document.getElementById('hudBrakeBar');
const hudDriftPill = document.getElementById('hudDriftPill');
const hudSpeedVal = document.getElementById('hudSpeedVal');
const hudRpmFill = document.getElementById('hudRpmFill');
const hudRpmVal = document.getElementById('hudRpmVal');
const hudInputSource = document.getElementById('hudInputSource');
const hudGearVal = document.getElementById('hudGearVal');

const state = {
  roomId: null,
  selectedIp: null,
  controllerUrl: '',
  interfaces: [],
  controllerConnected: false,
  failsafeActive: false,
  lastTelemetryAt: 0,
  phoneInput: {
    steer: 0,
    rawSteer: 0,
    rawDeg: 0,
    throttle: 0,
    brake: 0,
    handbrake: 0,
    gear: 'P',
  },
};

let packetCountInWindow = 0;
setInterval(() => {
  dbgRateBadge.textContent = `${packetCountInWindow} Hz`;
  packetCountInWindow = 0;
}, 1000);

function setConnectionBadge(mode, text) {
  connectionBadge.classList.remove('status-waiting', 'status-connected', 'status-error');
  connectionBadge.classList.add(`status-${mode}`);
  connectionBadgeText.textContent = text;
}

// Keyboard + 3D Engine Setup
const keyboard = new KeyboardController();

function resolveActiveInputs(physicsState) {
  if (keyboard.hasDrivingInput()) {
    hudInputSource.textContent = 'KEYBOARD';
    return keyboard.getState(physicsState.speed);
  }

  if (state.controllerConnected) {
    const staleMs = Date.now() - state.lastTelemetryAt;
    if (state.lastTelemetryAt > 0 && staleMs > HEARTBEAT_TIMEOUT_MS) {
      if (!state.failsafeActive) {
        triggerFailsafe('Controller Heartbeat Timeout');
      }
    }
  }

  if (state.failsafeActive) {
    hudInputSource.textContent = 'FAILSAFE';
    return {
      steer: 0,
      throttle: 0,
      brake: Math.abs(physicsState.speed) > 0.2 ? 0.5 : 0,
      handbrake: 0,
      gear: physicsState.gear || 'D',
    };
  }

  if (state.controllerConnected) {
    hudInputSource.textContent = 'IPHONE GYRO';
    return state.phoneInput;
  }

  hudInputSource.textContent = 'IDLE / KEYBOARD';
  return keyboard.getState(physicsState.speed);
}

function triggerFailsafe(label) {
  state.failsafeActive = true;
  state.phoneInput.throttle = 0;
  state.phoneInput.brake = 0.5;
  setConnectionBadge('error', label || 'Controller Disconnected');
  failsafeBanner.classList.remove('hidden');
}

function clearFailsafe() {
  state.failsafeActive = false;
  failsafeBanner.classList.add('hidden');
}

const engine = new DrivingEngine(gameViewport, {
  getInputs: resolveActiveInputs,
  onTelemetry(physics, inputs, perf) {
    // Update bottom racing HUD
    hudSpeedVal.textContent = String(Math.round(physics.speedKmh));
    hudRpmVal.textContent = `${Math.round(physics.rpm)} RPM`;
    hudRpmFill.style.width = `${Math.min(100, Math.max(8, (physics.rpm / 7400) * 100))}%`;

    const displayGear = physics.gear === 'D' ? `D${physics.autoStep}` : physics.gear;
    hudGearVal.textContent = displayGear;

    const wheelDeg = (inputs.steer || 0) * 135;
    hudWheelSvg.style.transform = `rotate(${wheelDeg.toFixed(1)}deg)`;

    const tPct = Math.round((inputs.throttle || 0) * 100);
    const bPct = Math.round((inputs.brake || 0) * 100);
    hudThrottleBar.style.width = `${tPct}%`;
    hudBrakeBar.style.width = `${bPct}%`;
    hudDriftPill.classList.toggle('hidden', !physics.drifting);

    hudCameraBtn.textContent = `Cam: ${perf.cameraMode.charAt(0).toUpperCase() + perf.cameraMode.slice(1)}`;

    // Debug panel updates (only DOM write when visible)
    if (!telemetryDebugPanel.classList.contains('hidden')) {
      dbgFpsBadge.textContent = `${perf.fps} FPS`;
      dbgDrawBadge.textContent = `${perf.drawCalls} DC`;
      dbgSmoothSteer.textContent = `${(inputs.steer >= 0 ? '+' : '')}${Number(inputs.steer).toFixed(2)}`;
      dbgRawSteer.textContent = `${(state.phoneInput.rawSteer >= 0 ? '+' : '')}${Number(state.phoneInput.rawSteer).toFixed(2)}`;
      dbgRawDeg.textContent = `${Number(state.phoneInput.rawDeg).toFixed(1)}°`;
      dbgThrottleVal.textContent = `${tPct}%`;
      dbgBrakeVal.textContent = `${bPct}%`;
      dbgHandbrakeVal.textContent = inputs.handbrake ? 'ON' : 'OFF';
      dbgSurfaceVal.textContent = physics.surface;
    }
  },
});

keyboard.onCameraCycle = () => engine.cycleCamera();
keyboard.onResetCar = () => engine.resetVehicle();
keyboard.onHeadlightsToggle = () => engine.toggleHeadlights();

engine.start();

// UI Controls
closeLobbyBtn.addEventListener('click', () => lobbyModal.classList.add('hidden'));
hudQrBtn.addEventListener('click', () => lobbyModal.classList.toggle('hidden'));
failsafeQrBtn.addEventListener('click', () => lobbyModal.classList.remove('hidden'));
hudCameraBtn.addEventListener('click', () => engine.cycleCamera());
hudResetBtn.addEventListener('click', () => engine.resetVehicle());
hudDebugBtn.addEventListener('click', () => telemetryDebugPanel.classList.toggle('hidden'));

async function loadNetworkInfo() {
  try {
    const res = await fetch('/api/network');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    state.interfaces = data.interfaces || [];
    certMethodText.textContent = `TLS: ${data.certMethod || 'https'}`;
    interfaceSelect.innerHTML = '';

    if (state.interfaces.length === 0) {
      const opt = document.createElement('option');
      opt.value = '127.0.0.1';
      opt.textContent = 'Localhost fallback (127.0.0.1) — No LAN adapter found';
      interfaceSelect.appendChild(opt);
      state.selectedIp = '127.0.0.1';
      networkHint.textContent = 'No active Wi-Fi or Hotspot IPv4 interface detected.';
    } else {
      for (const iface of state.interfaces) {
        const opt = document.createElement('option');
        opt.value = iface.address;
        opt.textContent = iface.label;
        interfaceSelect.appendChild(opt);
      }
      const stillExists = state.interfaces.some((i) => i.address === state.selectedIp);
      state.selectedIp = stillExists ? state.selectedIp : data.primaryIp;
      interfaceSelect.value = state.selectedIp;
      const selectedInfo = state.interfaces.find((i) => i.address === state.selectedIp);
      networkHint.textContent = `Selected ${selectedInfo?.kind.toUpperCase()} (${state.selectedIp})`;
    }

    await refreshQrCode();
  } catch (err) {
    console.error('[Lobby] Network discovery error:', err);
    networkHint.textContent = 'Failed to query /api/network.';
  }
}

async function refreshQrCode() {
  if (!state.roomId || !state.selectedIp) return;

  try {
    const params = new URLSearchParams({ room: state.roomId, ip: state.selectedIp });
    const res = await fetch(`/api/qr?${params.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.controllerUrl = data.url;
    controllerUrlText.textContent = data.url;
    qrContainer.innerHTML = data.svg;
  } catch (err) {
    qrContainer.innerHTML = `<div class="qr-loading">QR error: ${err.message}</div>`;
  }
}

function connectDesktopSocket() {
  const socket = io({ transports: ['websocket', 'polling'] });

  socket.on('connect', () => {
    socketStatusText.textContent = 'Server Socket: Connected (WSS)';
    socket.emit('room:host');
  });

  socket.on('disconnect', () => {
    socketStatusText.textContent = 'Server Socket: Reconnecting...';
    setConnectionBadge('error', 'Server Disconnected');
  });

  socket.on('room:created', async ({ roomId }) => {
    state.roomId = roomId;
    roomPill.textContent = `ROOM: ${roomId}`;
    pairedDevicePanel.classList.add('hidden');
    setConnectionBadge('waiting', 'Waiting for Controller');
    await refreshQrCode();
  });

  socket.on('controller:connected', ({ deviceLabel, connectedAt }) => {
    const timeStr = new Date(connectedAt || Date.now()).toLocaleTimeString();
    state.controllerConnected = true;
    state.lastTelemetryAt = Date.now();
    clearFailsafe();
    setConnectionBadge('connected', 'Controller Connected');
    pairedDevicePanel.classList.remove('hidden');
    pairedDeviceMeta.textContent = `${deviceLabel || 'Mobile Controller'} • Paired at ${timeStr}`;
    lobbyModal.classList.add('hidden');
  });

  socket.on('controller:disconnected', () => {
    state.controllerConnected = false;
    hudPingPill.textContent = '-- ms';
    pairedDevicePanel.classList.add('hidden');
    triggerFailsafe('Controller Disconnected');
  });

  socket.on('ctrl:rtt', ({ rttMs }) => {
    if (typeof rttMs === 'number') {
      state.lastTelemetryAt = Date.now();
      hudPingPill.textContent = `${rttMs} ms`;
    }
  });

  // Compact 60Hz array: [steer, rawSteer, rawDeg, throttle, brake, handbrake, gear, seq]
  socket.on('ctrl:t', (payload) => {
    if (!Array.isArray(payload) || payload.length < 7) return;
    packetCountInWindow += 1;
    state.lastTelemetryAt = Date.now();

    if (state.failsafeActive) {
      clearFailsafe();
      setConnectionBadge('connected', 'Controller Connected');
    }

    state.phoneInput.steer = Number(payload[0]) || 0;
    state.phoneInput.rawSteer = Number(payload[1]) || 0;
    state.phoneInput.rawDeg = Number(payload[2]) || 0;
    state.phoneInput.throttle = Number(payload[3]) || 0;
    state.phoneInput.brake = Number(payload[4]) || 0;
    state.phoneInput.handbrake = payload[5] ? 1 : 0;
    state.phoneInput.gear = String(payload[6] || 'P');
  });
}

interfaceSelect.addEventListener('change', async () => {
  state.selectedIp = interfaceSelect.value;
  await refreshQrCode();
});

refreshNetBtn.addEventListener('click', () => loadNetworkInfo());

copyUrlBtn.addEventListener('click', async () => {
  if (!state.controllerUrl) return;
  try {
    await navigator.clipboard.writeText(state.controllerUrl);
    copyUrlBtn.textContent = 'Copied!';
    setTimeout(() => {
      copyUrlBtn.textContent = 'Copy';
    }, 1500);
  } catch {
    copyUrlBtn.textContent = 'Select URL';
  }
});

loadNetworkInfo();
connectDesktopSocket();
