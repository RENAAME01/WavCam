import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import forge from 'node-forge';

export interface CertBundle {
  caCertPem: string;
  serverCertPem: string;
  serverKeyPem: string;
  caFingerprint: string;
  sanIps: string[];
}

function randomSerialHex(): string {
  // Positive 16-byte serial number (leading byte < 0x80)
  const buf = crypto.randomBytes(16);
  buf[0] = buf[0] & 0x7f;
  if (buf[0] === 0) buf[0] = 0x01;
  return buf.toString('hex');
}

function generateRootCA(): { certPem: string; keyPem: string } {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = randomSerialHex();

  const now = new Date();
  cert.validity.notBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  cert.validity.notAfter = new Date(now.getTime() + 10 * 365 * 24 * 60 * 60 * 1000);

  const attrs = [
    { name: 'commonName', value: 'WavCam Local Root CA' },
    { name: 'organizationName', value: 'WavCam Local' },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);

  cert.setExtensions([
    { name: 'basicConstraints', cA: true, critical: true },
    { name: 'keyUsage', keyCertSign: true, cRLSign: true, digitalSignature: true, critical: true },
    { name: 'subjectKeyIdentifier' },
  ]);

  cert.sign(keys.privateKey, forge.md.sha256.create());

  return {
    certPem: forge.pki.certificateToPem(cert),
    keyPem: forge.pki.privateKeyToPem(keys.privateKey),
  };
}

function generateLeafCert(
  caCertPem: string,
  caKeyPem: string,
  ips: string[]
): { certPem: string; keyPem: string } {
  const caCert = forge.pki.certificateFromPem(caCertPem);
  const caKey = forge.pki.privateKeyFromPem(caKeyPem);

  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = randomSerialHex();

  // Strictly <= 397 days so iOS Safari 13+ / Android Chrome accept the leaf cert when CA is trusted
  const now = new Date();
  cert.validity.notBefore = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  cert.validity.notAfter = new Date(now.getTime() + 390 * 24 * 60 * 60 * 1000);

  const primaryIp = ips[0] || '127.0.0.1';
  cert.setSubject([
    { name: 'commonName', value: primaryIp },
    { name: 'organizationName', value: 'WavCam Local Server' },
  ]);
  cert.setIssuer(caCert.subject.attributes);

  const uniqueIps = Array.from(new Set([...ips, '127.0.0.1']));
  const altNames: Array<{ type: number; value?: string; ip?: string }> = [
    { type: 2, value: 'localhost' },
    ...uniqueIps.map((ip) => ({ type: 7, ip })),
  ];

  cert.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    {
      name: 'keyUsage',
      digitalSignature: true,
      keyEncipherment: true,
      critical: true,
    },
    { name: 'extKeyUsage', serverAuth: true },
    { name: 'subjectAltName', altNames },
    { name: 'subjectKeyIdentifier' },
    { name: 'authorityKeyIdentifier', keyIdentifier: true, authorityCertIssuer: true, serialNumber: true },
  ]);

  cert.sign(caKey, forge.md.sha256.create());

  return {
    certPem: forge.pki.certificateToPem(cert),
    keyPem: forge.pki.privateKeyToPem(keys.privateKey),
  };
}

function getFingerprint(certPem: string): string {
  const cert = forge.pki.certificateFromPem(certPem);
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  const sha = forge.md.sha256.create().update(der).digest().toHex().toUpperCase();
  return sha.match(/.{1,2}/g)?.slice(0, 12).join(':') ?? sha;
}

export class LocalCertManager {
  private certDir: string;
  private caCertPath: string;
  private caKeyPath: string;
  private cachedBundle: CertBundle | null = null;

  constructor(userDataDir: string) {
    this.certDir = path.join(userDataDir, 'certs');
    this.caCertPath = path.join(this.certDir, 'wavcam-root-ca.crt');
    this.caKeyPath = path.join(this.certDir, 'wavcam-root-ca.key');
  }

  public ensureCertificates(ips: string[]): CertBundle {
    fs.mkdirSync(this.certDir, { recursive: true });

    let caCertPem: string;
    let caKeyPem: string;

    if (fs.existsSync(this.caCertPath) && fs.existsSync(this.caKeyPath)) {
      caCertPem = fs.readFileSync(this.caCertPath, 'utf8');
      caKeyPem = fs.readFileSync(this.caKeyPath, 'utf8');
    } else {
      const ca = generateRootCA();
      caCertPem = ca.certPem;
      caKeyPem = ca.keyPem;
      fs.writeFileSync(this.caCertPath, caCertPem, 'utf8');
      fs.writeFileSync(this.caKeyPath, caKeyPem, { encoding: 'utf8', mode: 0o600 });
    }

    const sortedIps = Array.from(new Set([...ips, '127.0.0.1'])).sort();
    if (
      this.cachedBundle &&
      this.cachedBundle.caCertPem === caCertPem &&
      JSON.stringify(this.cachedBundle.sanIps) === JSON.stringify(sortedIps)
    ) {
      return this.cachedBundle;
    }

    const leaf = generateLeafCert(caCertPem, caKeyPem, sortedIps);
    this.cachedBundle = {
      caCertPem,
      serverCertPem: leaf.certPem,
      serverKeyPem: leaf.keyPem,
      caFingerprint: getFingerprint(caCertPem),
      sanIps: sortedIps,
    };
    return this.cachedBundle;
  }

  public resetRootCA(ips: string[]): CertBundle {
    if (fs.existsSync(this.caCertPath)) fs.unlinkSync(this.caCertPath);
    if (fs.existsSync(this.caKeyPath)) fs.unlinkSync(this.caKeyPath);
    this.cachedBundle = null;
    return this.ensureCertificates(ips);
  }
}
