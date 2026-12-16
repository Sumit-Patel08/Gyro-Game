import { setupCertificates } from '../server/certs.js';

function main(): void {
  const forceSelfSigned = process.argv.includes('--selfsigned');
  const meta = setupCertificates({ forceSelfSigned });

  console.log('');
  console.log('=== LocalWheel HTTPS Certificate Ready ===');
  console.log(`Method:     ${meta.method}`);
  console.log(`Hosts/SANs: ${meta.hosts.join(', ')}`);
  if (meta.fingerprint) {
    console.log(`SHA-1 FP:   ${meta.fingerprint}`);
  }
  console.log(`Generated:  ${meta.generatedAt}`);
  console.log('');
  if (meta.method === 'selfsigned') {
    console.log('Note: Using a self-signed certificate.');
    console.log('On iPhone Safari, tap "Show Details" -> "visit this website" on first load,');
    console.log('or see SETUP.md for mkcert instructions to eliminate browser warnings.');
  }
}

main();
