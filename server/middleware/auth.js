// Zero-dependency Firebase ID token verifier using Node's built-in crypto
// Verifies RS256 signatures directly against Google's public x509 certificates.
const crypto = require('crypto');

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts = null;
let cacheExpiresAt = 0;

function base64UrlToBuffer(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

function parseMaxAgeSeconds(cacheControlHeader) {
  if (!cacheControlHeader) return 3600;
  const match = cacheControlHeader.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  return Math.max(60, Math.min(86400, parseInt(match[1], 10)));
}

async function getGooglePublicCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < cacheExpiresAt) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${res.status})`);
  }
  const certs = await res.json();
  const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
  cachedCerts = certs;
  cacheExpiresAt = now + maxAgeSec * 1000;
  return certs;
}

function verifyJwtWithCerts(token, certs, projectId, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== 'string' || !token) {
    throw new Error('Missing authentication token.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));
  } catch {
    throw new Error('Invalid token encoding.');
  }

  if (header.alg !== 'RS256') {
    throw new Error('Unsupported token algorithm.');
  }
  if (!header.kid || !certs || !certs[header.kid]) {
    const err = new Error('Unknown token signing key.');
    err.code = 'UNKNOWN_KID';
    throw err;
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = base64UrlToBuffer(signatureB64);
  if (!verifier.verify(certs[header.kid], signature)) {
    throw new Error('Invalid token signature.');
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const CLOCK_SKEW = 60;

  if (payload.aud !== projectId) throw new Error('Invalid token audience.');
  if (payload.iss !== expectedIssuer) throw new Error('Invalid token issuer.');
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    throw new Error('Invalid token subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds - CLOCK_SKEW) {
    throw new Error('Token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSeconds + CLOCK_SKEW) {
    throw new Error('Token issued in the future.');
  }
  if (typeof payload.auth_time !== 'number' || payload.auth_time > nowSeconds + CLOCK_SKEW) {
    throw new Error('Invalid token auth_time.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.toLowerCase() : null,
    emailVerified: Boolean(payload.email_verified),
    name: typeof payload.name === 'string' ? payload.name : null,
  };
}

function getFirebaseProjectId() {
  return (process.env.FIREBASE_PROJECT_ID || process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || '').trim();
}

async function requireAuth(req, res, next) {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    console.error('FIREBASE_PROJECT_ID is not configured on the server.');
    return res.status(503).json({ error: 'Authentication service is not configured.' });
  }

  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const token = header.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  try {
    let certs = await getGooglePublicCerts(false);
    try {
      req.user = verifyJwtWithCerts(token, certs, projectId);
      return next();
    } catch (err) {
      if (err.code === 'UNKNOWN_KID') {
        certs = await getGooglePublicCerts(true);
        req.user = verifyJwtWithCerts(token, certs, projectId);
        return next();
      }
      throw err;
    }
  } catch (err) {
    console.warn('Auth verification failed:', err.message);
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }
}

module.exports = {
  requireAuth,
  verifyJwtWithCerts,
  getFirebaseProjectId,
};
