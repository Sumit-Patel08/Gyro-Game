# LocalWheel — Self-Hosted 3D Driving Simulator with iPhone Gyroscope Steering

**LocalWheel** is a completely offline-capable, zero-cloud, local-network 3D driving simulator. A Windows laptop runs a local HTTPS Node.js server hosting both a Three.js 3D driving game and a low-latency mobile steering wheel web app for iPhone Safari.

---

## Architecture

```mermaid
flowchart LR
  subgraph Phone["iPhone Safari (HTTPS / WSS)"]
    S1["DeviceOrientationEvent<br/>(beta, gamma, screen.orientation.angle)"]
    S2["SensorProcessor DSP<br/>(Gravity Vector -> Tare -> Deadzone -> EMA -> Clamp)"]
    S3["PointerEvents Multi-Touch<br/>(Throttle, Brake, Handbrake, P/R/N/D)"]
    S1 --> S2 --> S4["60Hz socket.volatile.emit('ctrl:t')"]
    S3 --> S4
  end

  subgraph Server["Windows Laptop — Node.js HTTPS Server (0.0.0.0:3000)"]
    E1["Express Static + /api/network + /api/qr"]
    E2["RoomManager (6-char Pairing Token)"]
    E3["Socket.IO WSS Relay + Heartbeat Touch"]
  end

  subgraph Desktop["Desktop Browser (Three.js 60 FPS)"]
    D1["QR Pairing Lobby & LAN Adapter Selector"]
    D2["Watchdog Failsafe (>1s timeout -> Brake)"]
    D3["Fixed-Timestep VehiclePhysics + TrackSampler"]
    D4["Three.js World, Sports Coupe & Chase/Hood/Orbit Cam"]
    D2 --> D3 --> D4
  end

  S4 -- "WSS (LAN / Hotspot)" --> E3
  E3 -- "volatile ctrl:t" --> D2
  E1 --> D1
```

### Key Directories
- `server/` — TypeScript HTTPS + Socket.IO server (`index.ts`), LAN IPv4 discovery (`network.ts`), room pairing (`rooms.ts`), and cert management (`certs.ts`).
- `scripts/` — Automated TLS certificate setup (`setup-certs.ts`).
- `public/controller/` — Landscape-locked mobile steering controller, `sensorProcessor.js` DSP pipeline, multi-touch `PointerEvents` pedals, Wake Lock, and touch-steering fallback.
- `public/game/` — Three.js 3D driving engine (`engine.js`, `world.js`, `carModel.js`, `cameraRig.js`, `physics.js`, `track.js`, `keyboard.js`, `main.js`) with racing HUD & failsafe overlay.
- `tests/` — Automated unit tests (`node --test`) for sensor DSP, vehicle physics, track boundary collision, and room/network utilities.

---

## Quick Start

### 1. Install & Generate Local HTTPS Certificates

```powershell
npm install
npm run setup-certs
```

`npm run setup-certs` automatically uses `mkcert` if installed, or generates an iOS-compatible 2048-bit SHA-256 self-signed certificate (`certs/cert.pem`, `certs/key.pem`) covering `localhost`, `127.0.0.1`, and your active LAN/Hotspot IPv4 addresses.

### 2. Open Windows Firewall (One-Time Setup)

Run **PowerShell as Administrator**:

```powershell
New-NetFirewallRule -DisplayName "LocalWheel HTTPS Server (Port 3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
```

### 3. Start the Server

```powershell
npm start
```

Open `https://localhost:3000` on your laptop browser and accept the local certificate prompt.

---

## Connecting Your iPhone (2 Modes)

### Mode A: Windows Mobile Hotspot (Lowest Latency, Works Anywhere)
1. Open **Windows Settings → Network & internet → Mobile hotspot** and toggle it **On**.
2. Connect your iPhone to the laptop's hotspot Wi-Fi network.
3. Click **Refresh** in the desktop lobby if you turned on the hotspot after starting the server — LocalWheel automatically prioritizes `192.168.137.1`.
4. Scan the QR code with the iPhone Camera app.

### Mode B: Shared Wi-Fi Network
1. Connect both your Windows laptop and iPhone to the same Wi-Fi network.
2. Ensure Windows treats the Wi-Fi network as **Private** (**Settings → Network & internet → Wi-Fi → Network profile type → Private**).
3. Scan the QR code from the desktop lobby.
   - *Note:* Public/campus/guest Wi-Fi networks often enable **AP/Client Isolation**, which blocks phone-to-laptop LAN traffic. Use Mode A (Mobile Hotspot) if the phone times out connecting.

---

## iOS Safari HTTPS & Motion Sensor Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Safari shows **"This Connection Is Not Private"** | Default self-signed certificate | Tap **Show Details → visit this website → Visit Website**, or install `mkcert` (see `SETUP.md`). |
| Steering doesn't move after loading | iOS requires a tap gesture for `DeviceOrientationEvent.requestPermission()` | Tap **"Tap to Connect & Enable Motion Sensors"** and tap **Allow**. |
| iPhone cannot reach `https://<IP>:3000` | Windows Firewall blocking port `3000`, Public network profile, or wrong adapter selected | Run the Firewall PowerShell command above, set network profile to **Private**, or select the active Wi-Fi/Hotspot adapter from the desktop dropdown. |
| Screen dims mid-drive | Safari Wake Lock released or unsupported | Keep Low Power Mode off; LocalWheel auto-reacquires Screen Wake Lock on visibility restore. |
| Steering feels tilted or inverted | Held at a different angle or rotated 180° | Hold phone comfortably in landscape and tap **Calibrate Center**. Orientation `90°` vs `-90°/270°` is compensated automatically. |

---

## Controls Reference

### iPhone Controller
- **Tilt Left / Right:** Steering (`[-1, 1]` smoothed via EMA low-pass filter, ±3° default deadzone)
- **Right Pedal (`GAS`):** Multi-touch analog accelerator (slide vertically for modulation)
- **Left Pedal (`BRAKE`):** Multi-touch analog brake
- **`HANDBRAKE`:** Hold while cornering to initiate controlled drift
- **`+ UP` / `- DOWN` Paddles:** Sequential 5-speed upshift & downshift (`1–5`) with LED shift lights
- **`R` / `N` / `1ST`:** Quick Reverse, Neutral, and 1st-gear buttons
- **`Calibrate Center`:** Zeroes steering to your current hand posture
- **`Max Tilt` Slider / `DZ`:** Adjusts steering sensitivity (`20°–75°`) and deadzone (`0° / ±1° / ±3° / ±5°`)
- **`Gyro: ON / Touch Steer`:** Seamless touch-steering slider fallback for devices without gyroscopes

### Desktop Keyboard Fallback
- **`W / S` or `↑ / ↓`:** Throttle / Brake (holding `S` from standstill auto-shifts to Reverse)
- **`A / D` or `← / →`:** Steer Left / Right
- **`E / Q`:** Upshift / Downshift sequentially (`R ↔ N ↔ 1 ↔ 2 ↔ 3 ↔ 4 ↔ 5`)
- **`1–5`, `R`, `N`:** Direct gear selection
- **`Space`:** Handbrake (Drift)
- **`Shift`:** Brake
- **`C`:** Cycle Camera (`Chase` → `Hood` → `Orbit`)
- **`F`:** Reset car to start/finish line
- **`H`:** Toggle headlights

---

## Testing

Run the automated test suite (TypeScript build + sensor DSP, physics, track boundary, and pairing tests):

```powershell
npm test
```
