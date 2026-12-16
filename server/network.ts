import os from 'node:os';

export interface LanInterface {
  name: string;
  address: string;
  netmask: string;
  cidr: string | null;
  mac: string;
  kind: 'hotspot' | 'wifi' | 'ethernet' | 'other';
  priority: number;
  label: string;
}

export interface NetworkDiscoveryResult {
  primaryIp: string | null;
  interfaces: LanInterface[];
}

const VIRTUAL_INTERFACE_PATTERN =
  /vethernet|wsl|hyper-v|docker|br-|veth|vmware|vmnet|virtualbox|vbox|loopback|tailscale|zerotier|wireguard|wintun|npcap|bluetooth|isatap|teredo|hamachi|radmin/i;

const HOTSPOT_INTERFACE_PATTERN = /local area connection\*|wi-?fi direct|hotspot/i;
const WIFI_INTERFACE_PATTERN = /wi-?fi|wlan|wireless|airport/i;
const ETHERNET_INTERFACE_PATTERN = /ethernet|eth\d|en\d|realtek|intel\(r\) ethernet/i;

function isPrivateRfc1918(ip: string): { isPrivate: boolean; bonus: number } {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
    return { isPrivate: false, bonus: 0 };
  }
  const [a, b] = parts;
  if (a === 192 && b === 168) {
    return { isPrivate: true, bonus: 20 };
  }
  if (a === 10) {
    return { isPrivate: true, bonus: 15 };
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return { isPrivate: true, bonus: 10 };
  }
  return { isPrivate: false, bonus: 0 };
}

function isLinkLocalOrLoopback(ip: string): boolean {
  return ip.startsWith('127.') || ip.startsWith('169.254.') || ip === '0.0.0.0';
}

function classifyInterface(
  name: string,
  ip: string
): { kind: LanInterface['kind']; priority: number; kindLabel: string } {
  const { bonus } = isPrivateRfc1918(ip);

  // Windows Mobile Hotspot defaults to 192.168.137.1 on "Local Area Connection* X"
  if (ip === '192.168.137.1' || HOTSPOT_INTERFACE_PATTERN.test(name)) {
    return { kind: 'hotspot', priority: 100 + bonus, kindLabel: 'Mobile Hotspot' };
  }

  if (WIFI_INTERFACE_PATTERN.test(name)) {
    return { kind: 'wifi', priority: 80 + bonus, kindLabel: 'Wi-Fi' };
  }

  if (ETHERNET_INTERFACE_PATTERN.test(name)) {
    return { kind: 'ethernet', priority: 60 + bonus, kindLabel: 'Ethernet' };
  }

  return { kind: 'other', priority: 20 + bonus, kindLabel: name };
}

/**
 * Discovers active, non-virtual LAN IPv4 interfaces suitable for local mobile pairing.
 * Prioritizes Windows Mobile Hotspot and Wi-Fi adapters over wired Ethernet and generic adapters.
 */
export function discoverLanInterfaces(): NetworkDiscoveryResult {
  const rawInterfaces = os.networkInterfaces();
  const candidates: LanInterface[] = [];

  for (const [name, entries] of Object.entries(rawInterfaces)) {
    if (!entries || VIRTUAL_INTERFACE_PATTERN.test(name)) {
      continue;
    }

    for (const entry of entries) {
      const family = String(entry.family);
      if (family !== 'IPv4' && family !== '4') {
        continue;
      }
      if (entry.internal || isLinkLocalOrLoopback(entry.address)) {
        continue;
      }

      const { kind, priority, kindLabel } = classifyInterface(name, entry.address);
      candidates.push({
        name,
        address: entry.address,
        netmask: entry.netmask,
        cidr: entry.cidr ?? null,
        mac: entry.mac,
        kind,
        priority,
        label: `${kindLabel} — ${entry.address} (${name})`,
      });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority || a.address.localeCompare(b.address));

  return {
    primaryIp: candidates[0]?.address ?? null,
    interfaces: candidates,
  };
}

/**
 * Validates whether a requested IP address belongs to one of the host's active LAN interfaces
 * or localhost fallback.
 */
export function isAllowedHostIp(ip: string): boolean {
  if (ip === '127.0.0.1' || ip === 'localhost') {
    return true;
  }
  const { interfaces } = discoverLanInterfaces();
  return interfaces.some((iface) => iface.address === ip);
}
