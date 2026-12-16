# LocalWheel — HTTPS, Windows Firewall & iOS Setup Guide

Because iOS Safari strictly blocks `DeviceOrientationEvent` (gyroscope/tilt sensors) over plain `http://`, **LocalWheel** runs entirely over local **HTTPS** on port `3000`.

---

## 1. Generate Local HTTPS Certificates

Run the automated setup script:

```bash
npm run setup-certs
```

What this does:
1. Checks if [`mkcert`](https://github.com/FiloSottile/mkcert) is installed and uses it to generate locally-trusted certificates in `certs/`.
2. If `mkcert` is not installed, automatically generates an iOS-compatible self-signed certificate (`certs/cert.pem` and `certs/key.pem`) containing SAN entries for `localhost`, `127.0.0.1`, and all detected active LAN / Mobile Hotspot IPv4 addresses.

> **Tip:** If your laptop's Wi-Fi IP changes (e.g., switching from Home Wi-Fi to Windows Mobile Hotspot), re-run `npm run setup-certs` so the certificate SAN includes the new IP.

---

## 2. Open Windows Firewall Port 3000

Your Windows laptop must allow inbound TCP traffic on port `3000` for your iPhone to reach the server.

Run **PowerShell as Administrator**:

```powershell
New-NetFirewallRule -DisplayName "LocalWheel HTTPS Server (Port 3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
```

Also ensure your current Wi-Fi or Hotspot network profile in Windows is set to **Private** (Windows Settings → Network & internet → Wi-Fi → Network profile type → **Private**).

---

## 3. Connect Your iPhone (Wi-Fi or Windows Mobile Hotspot)

### Option A: Shared Wi-Fi
Connect both your Windows laptop and iPhone to the same Wi-Fi router (note: some public/campus/guest Wi-Fi networks enable "AP/Client Isolation" which blocks device-to-device traffic — if scanning fails, use Option B).

### Option B: Windows Mobile Hotspot (Recommended for Lowest Latency)
1. On Windows: **Settings → Network & internet → Mobile hotspot → Turn On** (share over Wi-Fi).
2. Connect your iPhone to the Windows Hotspot Wi-Fi network.
3. LocalWheel automatically prioritizes the Hotspot IP (`192.168.137.1`).

---

## 4. Trust the Self-Signed Certificate on iPhone (Safari)

When you first scan the QR code on your desktop lobby:

1. **Using self-signed cert (default):**
   - Safari will show **"This Connection Is Not Private"**.
   - Tap **Show Details** → **visit this website** → **Visit Website**.
   - *(Optional for persistent trust without warnings)*: Download the cert or use `mkcert` rootCA via AirDrop and enable it in **Settings → General → VPN & Device Management** and **Settings → General → About → Certificate Trust Settings**.
2. **Using `mkcert` (zero browser warning):**
   - Install `mkcert` on Windows (`winget install FiloSottile.mkcert` then `mkcert -install`).
   - Run `npm run setup-certs`.
   - AirDrop/email `mkcert -CAROOT`'s `rootCA.pem` to your iPhone, install the profile in **Settings → General → VPN & Device Management**, and toggle it on in **Settings → General → About → Certificate Trust Settings**.

3. **Allow Motion Sensors:**
   - Once the controller page loads, tap **"Tap to Connect & Enable Motion Sensors"** and tap **Allow** when iOS asks for Motion & Orientation access.
