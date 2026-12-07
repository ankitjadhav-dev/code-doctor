import { createPrivateKey } from 'node:crypto';

export function appSigningKey(raw: string) {
  try {
    if (raw.length > 32_768) throw new Error();
    const pem = raw.trim().replace(/\\r\\n|\\n|\r\n/g, '\n');
    if (!/^-----BEGIN (?:RSA )?PRIVATE KEY-----\n/.test(pem)) throw new Error();
    const key = createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'rsa') throw new Error();
    return pem;
  } catch {
    // Do not attach the input, an OpenSSL stack, or upstream errors.
    throw new Error('INVALID_APP_KEY');
  }
}
