import {
  createCipheriv, createDecipheriv, createPublicKey, createPrivateKey,
  diffieHellman, generateKeyPairSync, hkdfSync, randomBytes,
} from 'node:crypto';

// This repository is public, so members-only files are committed encrypted.
// Anyone can seal a file with the public key. Only the server can open one,
// with the private key kept in the site_secrets table.
// Layout of a sealed file: one-time public key (44) | iv (12) | tag (16) | data.

const fileKey = (privateKey, publicKey) =>
  Buffer.from(hkdfSync('sha256', diffieHellman({ privateKey, publicKey }), '', 'dpdpindia-members-v1', 32));

export function seal(publicKeyBase64, path, data) {
  const recipient = createPublicKey({ key: Buffer.from(publicKeyBase64, 'base64'), format: 'der', type: 'spki' });
  const once = generateKeyPairSync('x25519');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', fileKey(once.privateKey, recipient), iv);
  cipher.setAAD(Buffer.from(path));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([once.publicKey.export({ format: 'der', type: 'spki' }), iv, cipher.getAuthTag(), body]);
}

export function open(privateKeyBase64, path, sealed) {
  const privateKey = createPrivateKey({ key: Buffer.from(privateKeyBase64, 'base64'), format: 'der', type: 'pkcs8' });
  const once = createPublicKey({ key: sealed.subarray(0, 44), format: 'der', type: 'spki' });
  const decipher = createDecipheriv('aes-256-gcm', fileKey(privateKey, once), sealed.subarray(44, 56));
  decipher.setAAD(Buffer.from(path));
  decipher.setAuthTag(sealed.subarray(56, 72));
  return Buffer.concat([decipher.update(sealed.subarray(72)), decipher.final()]);
}
