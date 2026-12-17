# LocalWheel — Real-Time 3D Driving Simulator & Mobile Gyroscope Steering Wheel

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-WebGL%20PBR-000000?style=flat-square&logo=threedotjs&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-60Hz%20WSS-010101?style=flat-square&logo=socketdotio&logoColor=white)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-Render-46E3B7?style=flat-square&logo=render&logoColor=0B1220)](https://localwheel-3d-driving.onrender.com)

> **Live Demo:** **[https://localwheel-3d-driving.onrender.com](https://localwheel-3d-driving.onrender.com)** *(hosted on Render free tier — initial wake-up after inactivity may take ~30–50s)*

**LocalWheel** turns any smartphone (iPhone Safari or Android) into an ultra-low-latency wireless steering wheel and sequential paddle-shifter cockpit for a Three.js 3D driving simulator. Designed to run **100% offline over local HTTPS (Wi-Fi or Windows Mobile Hotspot)** with ~5 ms LAN latency—and also **cloud-ready for Render** behind a TLS reverse proxy.

---

## Screenshots

### 3D Alpine Highway & BMW M5 Competition (`Three.js` PBR)
![LocalWheel 3D Gameplay — BMW M5 Alpine Pass](docs/screenshots/gameplay-m5-mountain.png)

### Mobile Steering Wheel & 5-Speed Sequential Controller (iPhone Landscape)
![LocalWheel Mobile Controller — Sequential Paddle Shifters & Pedals](docs/screenshots/mobile-controller.png)

### Smart LAN / Hotspot QR Pairing Lobby
![LocalWheel Desktop QR Pairing Lobby](docs/screenshots/desktop-lobby.png)

---

## Key Engineering Highlights

- **Gimbal-Lock-Free iOS/Android Sensor DSP (`public/controller/sensorProcessor.js`):**
  - Converts `DeviceOrientationEvent` (`beta`, `gamma`) into a world-up gravity vector in device coordinates so holding the phone nearly upright never triggers Euler gimbal flips.
  - Compensates `screen.orientation.angle` (`90°` vs `-90°/270°`), supports one-tap **Calibrate Center**, configurable deadzone (`0° / ±1° / ±3° / ±5°`), sensitivity (`20°–75°`), and **EMA low-pass smoothing** clamped to `[-1, 1]`.
  - Handles iOS Safari's strict synchronous user-gesture requirement for `DeviceOrientationEvent.requestPermission()`, requests **Screen Wake Lock**, and falls back cleanly to an on-screen multi-touch steering slider if sensors are unavailable.
- **60Hz Volatile WSS Telemetry & Failsafe Watchdog (`server/index.ts`, `server/rooms.ts`):**
  - Streams compact numeric telemetry arrays (`[steer, rawSteer, rawDeg, throttle, brake, handbrake, gear, seq]`) at 60Hz via `socket.volatile.emit` so stale packets drop rather than queuing input lag.
  - Syncs vehicle speed and RPM shift-light telemetry back to the phone at 15Hz (`desk:hud` → `ctrl:hud`).
  - Automatic **>1s Heartbeat Failsafe**: if the phone locks or disconnects mid-drive, the desktop simulator smoothly releases throttle, engages braking, and opens a non-blocking reconnect modal.
- **Three.js Lofted Car & Procedural Alpine World (`public/game/`):**
  - **BMW M5 Competition Model (`carModel.js`):** Seamless cross-section lofted bodywork (`MeshPhysicalMaterial` clearcoat), flush curved glass cabin, `LatheGeometry` rounded tires with 10-spoke wheels, drilled brake rotors, glowing OLED L-shaped tail lights, quad exhaust shift flames, and `PMREMGenerator` sunset sky reflections.
  - **Fixed-Timestep 5-Speed Physics (`physics.js`, `track.js`):** Decoupled `60Hz` simulation on a `2.4+ km` 3D spline mountain pass (`TrackSampler`) featuring 5-speed sequential gearing (`1–5`, `N`, `R`) up to `305+ km/h`, momentum-preserving handbrake drift physics, solid chicane barriers, and knockable slalom cones.
- **Zero-Config Local HTTPS & Cloud Dual Mode (`server/certs.ts`, `server/network.ts`):**
  - Automatically prioritizes Windows Mobile Hotspot (`192.168.137.1`) and active Wi-Fi adapters while filtering out WSL, Hyper-V, Docker, and VPN interfaces.
  - Uses `mkcert` when installed or auto-generates an iOS-compliant 2048-bit SHA-256 self-signed SAN certificate (`npm run setup-certs`).
  - Seamlessly switches to HTTP-behind-TLS-proxy mode when `RENDER=true` or `CLOUD_PROXY=true` (`render.yaml` included).

---

## System Architecture

```mermaid
flowchart LR
  subgraph Phone["Mobile Controller (iPhone Safari / Android)"]
    S1["DeviceOrientationEvent<br/>(beta, gamma, orientation angle)"]
    S2["SensorProcessor DSP<br/>(Gravity Vector -> Tare -> Deadzone -> EMA)"]
    S3["Multi-Touch PointerEvents<br/>(Gas, Brake, Handbrake, +/- Shifters)"]
    S1 --> S2 --> S4["60Hz socket.volatile.emit('ctrl:t')"]
    S3 --> S4
  end

  subgraph Server["Node.js + Express + Socket.IO (Local HTTPS or Render Proxy)"]
    E1["Static Assets + Local Three.js Vendor"]
    E2["LAN Discovery + SVG QR Pairing (/api/qr)"]
    E3["RoomManager + Telemetry & HUD Relay"]
  end

  subgraph Desktop["Desktop 3D Simulator (Three.js 60 FPS)"]
    D1["QR Lobby & Live Circuit Minimap HUD"]
    D2["1s Heartbeat Failsafe Watchdog"]
    D3["Fixed-Timestep VehiclePhysics (1–5 Gears + Drift)"]
    D4["PMREM Sunset Reflections, Alpine Pass & Hurdles"]
    D2 --> D3 --> D4
  end

  S4 -- "WSS (LAN / Cloud)" --> E3
  E3 -- "volatile ctrl:t" --> D2
  D1 -- "15Hz desk:hud (RPM / Speed)" --> E3
  E3 -- "ctrl:hud LED Shift Lights" --> Phone
```

### Project Structure

```text
Gyro-Game/
├── server/
│   ├── index.ts          # Express + HTTPS/Cloud HTTP + Socket.IO server
│   ├── network.ts        # Smart LAN IPv4 adapter discovery & prioritization
│   ├── rooms.ts          # 6-char room pairing & controller lifecycle
│   └── certs.ts          # mkcert / iOS-compliant self-signed SAN cert manager
├── scripts/
│   └── setup-certs.ts    # CLI script for generating local TLS certificates
├── public/
│   ├── controller/       # Landscape mobile steering wheel & SensorProcessor DSP
│   └── game/             # Three.js world, M5 model, physics, camera rig & HUD
├── tests/
│   └── unit.test.mjs     # Node test suite for DSP, physics, track & rooms
├── docs/screenshots/     # Live gameplay, lobby & mobile controller screenshots
└── render.yaml           # One-click Render Blueprint deployment config
```

---

## Quick Start (Local Wi-Fi / Windows Hotspot)

### 1. Install Dependencies & Generate HTTPS Certs

```powershell
npm install
npm run setup-certs
```

### 2. Allow Inbound Port `3000` (One-Time, Admin PowerShell)

```powershell
New-NetFirewallRule -DisplayName "LocalWheel HTTPS Server (Port 3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Profile Private -Action Allow
```

### 3. Run Tests & Start Server

```powershell
npm test
npm start
```

1. Open `https://localhost:3000` on your laptop and accept the local certificate prompt (**Advanced → Proceed**).
2. Connect your iPhone to the same **Wi-Fi** (Private profile) or **Windows Mobile Hotspot**.
3. Scan the QR code with the iPhone Camera app and open in **Safari** (tap **Show Details → visit this website** on first load, then tap **Enable Motion Sensors**).

---

## Cloud Deployment (Render)

**Live Deployment:** [https://localwheel-3d-driving.onrender.com](https://localwheel-3d-driving.onrender.com)

This repository includes [render.yaml](render.yaml) for one-click deployment on Render (persistent Node.js service with WebSocket/WSS support):
1. Connect your GitHub repository in Render (`New → Blueprint`) using `render.yaml`.
2. Render sets `CLOUD_PROXY=true`, builds with `npm install && npm run build`, and serves the app over trusted HTTPS—no manual certificate setup needed on iPhone.

---

## Controls Reference

| Action | iPhone Controller | Desktop Keyboard |
| --- | --- | --- |
| **Steer** | Tilt left / right (or Touch Steer slider) | `A` / `D` or `←` / `→` |
| **Accelerate / Brake** | Multi-touch `GAS` / `BRAKE` analog pedals | `W` / `S` or `↑` / `↓` (`Shift` Brake) |
| **Handbrake (Drift)** | Hold `HANDBRAKE` while turning | `Space` |
| **Upshift / Downshift (`1–5`)** | `+ UP` / `- DOWN` paddle shifters | `E` / `Q` (or `1`–`5`) |
| **Reverse / Neutral** | `R` / `N` buttons | `R` / `N` |
| **Center Calibration** | `Calibrate Center` button | — |
| **Camera / Reset / Lights** | — | `C` Camera · `F` Reset · `H` Lights |

---

## Automated Tests

```powershell
npm test
```

Runs TypeScript compilation (`tsc`) and `node --test` suites verifying landscape orientation axis resolution, gimbal-lock continuity, deadzone/EMA/clamping, 5-speed M5 acceleration (`> 280 km/h`), handbrake drift slip, hurdle/cone collisions, edge handling, and room pairing.
