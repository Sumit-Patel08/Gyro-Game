import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import selfsigned from 'selfsigned';
import { discoverLanInterfaces } from './network.js';

export interface CertPaths {
  certsDir: string;
  certPath: string;
  keyPath: string;
  metaPath: string;
}

export interface CertMetadata {
  method: 'mkcert' | 'selfsigned' | 'existing';
  hosts: string[];
  generatedAt: string;
  fingerprint?: string;
}

export interface LoadedCerts {
  cert: Buffer;
  key: Buffer;
  meta: CertMetadata | null;
}

export function getCertPaths(rootDir = process.cwd()): CertPaths {
  const certsDir = path.join(rootDir, 'certs');
  return {
    certsDir,
    certPath: path.join(certsDir, 'cert.pem'),
    keyPath: path.join(certsDir, 'key.pem'),
    metaPath: path.join(certsDir, 'cert-meta.json'),
  };
}

function hasMkcert(): boolean {
  try {
    execFileSync('mkcert', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function collectTargetHosts(): { dnsNames: string[]; ipAddresses: string[] } {
  const dnsNames = ['localhost'];
  const ipSet = new Set<string>(['127.0.0.1']);

  const { interfaces } = discoverLanInterfaces();
  for (const iface of interfaces) {
    ipSet.add(iface.address);
  }

  return {
    dnsNames,
    ipAddresses: Array.from(ipSet),
  };
}

export function setupCertificates(options?: {
  rootDir?: string;
  forceSelfSigned?: boolean;
}): CertMetadata {
  const paths = getCertPaths(options?.rootDir);
  fs.mkdirSync(paths.certsDir, { recursive: true });

  const { dnsNames, ipAddresses } = collectTargetHosts();
  const allHosts = [...dnsNames, ...ipAddresses];

  if (!options?.forceSelfSigned && hasMkcert()) {
    execFileSync(
      'mkcert',
      ['-cert-file', paths.certPath, '-key-file', paths.keyPath, ...allHosts],
      { stdio: 'inherit' }
    );

    const meta: CertMetadata = {
      method: 'mkcert',
      hosts: allHosts,
      generatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(paths.metaPath, JSON.stringify(meta, null, 2), 'utf8');
    return meta;
  }

  // Generate an iOS Safari compliant 2048-bit SHA-256 self-signed cert with SANs (<= 365 days).
  const altNames = [
    ...dnsNames.map((value) => ({ type: 2, value })),
    ...ipAddresses.map((ip) => ({ type: 7, ip })),
  ];

  const attrs = [{ name: 'commonName', value: ipAddresses[1] ?? 'localhost' }];
  const generated = selfsigned.generate(attrs, {
    keySize: 2048,
    days: 365,
    algorithm: 'sha256',
    extensions: [
      {
        name: 'basicConstraints',
        cA: false,
      },
      {
        name: 'keyUsage',
        digitalSignature: true,
        keyEncipherment: true,
      },
      {
        name: 'extKeyUsage',
        serverAuth: true,
      },
      {
        name: 'subjectAltName',
        altNames,
      },
    ],
  });

  fs.writeFileSync(paths.certPath, generated.cert, 'utf8');
  fs.writeFileSync(paths.keyPath, generated.private, 'utf8');

  const meta: CertMetadata = {
    method: 'selfsigned',
    hosts: allHosts,
    generatedAt: new Date().toISOString(),
    fingerprint: generated.fingerprint,
  };
  fs.writeFileSync(paths.metaPath, JSON.stringify(meta, null, 2), 'utf8');
  return meta;
}

export function ensureAndLoadCertificates(rootDir = process.cwd()): LoadedCerts {
  const paths = getCertPaths(rootDir);

  if (!fs.existsSync(paths.certPath) || !fs.existsSync(paths.keyPath)) {
    console.log('[Certs] No HTTPS certificate found in certs/. Generating local certificate...');
    const meta = setupCertificates({ rootDir });
    console.log(`[Certs] Generated ${meta.method} certificate for: ${meta.hosts.join(', ')}`);
  }

  let meta: CertMetadata | null = null;
  if (fs.existsSync(paths.metaPath)) {
    try {
      meta = JSON.parse(fs.readFileSync(paths.metaPath, 'utf8')) as CertMetadata;
    } catch {
      meta = null;
    }
  }

  // Warn or refresh if current LAN IP isn't covered by our generated cert metadata.
  const { ipAddresses } = collectTargetHosts();
  if (meta && meta.method === 'selfsigned') {
    const missingIps = ipAddresses.filter((ip) => !meta!.hosts.includes(ip));
    if (missingIps.length > 0) {
      console.log(
        `[Certs] Detected new LAN IP(s) (${missingIps.join(', ')}); regenerating self-signed SAN certificate...`
      );
      meta = setupCertificates({ rootDir });
    }
  }

  return {
    cert: fs.readFileSync(paths.certPath),
    key: fs.readFileSync(paths.keyPath),
    meta,
  };
}
