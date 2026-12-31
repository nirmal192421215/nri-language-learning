const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { verifyJwtWithCerts } = require('../middleware/auth');
const {
  validateDisplayName,
  validateAvatar,
  validateLanguage,
  validateXpGained,
  validateChatMessage,
} = require('../middleware/validate');
const {
  ALL_MODULES,
  computeNextStreak,
  applyModuleAndXpUpdate,
  serializePublicLeaderboardUser,
} = require('../lib/progress');

function base64Url(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

function signTestJwt(payload, privateKey, kid = 'test-kid-1', alg = 'RS256') {
  const headerB64 = base64Url({ alg, kid, typ: 'JWT' });
  const payloadB64 = base64Url(payload);
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${headerB64}.${payloadB64}`);
  signer.end();
  const sig = signer.sign(privateKey).toString('base64url');
  return `${headerB64}.${payloadB64}.${sig}`;
}

test('verifyJwtWithCerts accepts valid Firebase RS256 token and rejects forged/expired tokens', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
  const otherKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

  const now = 1_700_000_000;
  const projectId = 'nri-kids-test';
  const certs = { 'test-kid-1': pubPem };

  const validToken = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_abc123',
      email: 'Kid@Example.com',
      email_verified: true,
      name: 'Aarav',
      iat: now - 10,
      auth_time: now - 10,
      exp: now + 3600,
    },
    privateKey
  );

  const decoded = verifyJwtWithCerts(validToken, certs, projectId, now);
  assert.equal(decoded.uid, 'uid_abc123');
  assert.equal(decoded.email, 'kid@example.com');
  assert.equal(decoded.emailVerified, true);

  // Wrong signature
  const forged = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_abc123',
      iat: now - 10,
      auth_time: now - 10,
      exp: now + 3600,
    },
    otherKeys.privateKey
  );
  assert.throws(() => verifyJwtWithCerts(forged, certs, projectId, now), /Invalid token signature/);

  // Wrong audience
  const wrongAud = signTestJwt(
    {
      aud: 'other-project',
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_abc123',
      iat: now - 10,
      auth_time: now - 10,
      exp: now + 3600,
    },
    privateKey
  );
  assert.throws(() => verifyJwtWithCerts(wrongAud, certs, projectId, now), /audience/);

  // Expired token
  const expired = signTestJwt(
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'uid_abc123',
      iat: now - 4000,
      auth_time: now - 4000,
      exp: now - 120,
    },
    privateKey
  );
  assert.throws(() => verifyJwtWithCerts(expired, certs, projectId, now), /expired/);
});

test('validateChatMessage blocks links, emails, phone numbers, and profanity', () => {
  assert.equal(validateChatMessage('Vanakkam friends!').value, 'Vanakkam friends!');
  assert.ok(validateChatMessage('visit https://evil.example').error);
  assert.ok(validateChatMessage('email me at kid@test.com').error);
  assert.ok(validateChatMessage('call +91 98765 43210').error);
  assert.ok(validateChatMessage('you are stupid').error);
  assert.ok(validateChatMessage('   ').error);
});

test('field validators enforce safe bounds and enums', () => {
  assert.equal(validateLanguage('kannada').value, 'kannada');
  assert.ok(validateLanguage('spanish').error);
  assert.equal(validateAvatar('monkey').value, 'monkey');
  assert.ok(validateAvatar('hacker').error);
  assert.equal(validateXpGained(100).value, 100);
  assert.ok(validateXpGained(99999).error);
  assert.ok(validateXpGained(-5).error);
  assert.ok(validateDisplayName('https://spam.com').error);
});

test('computeNextStreak uses UTC day boundaries accurately', () => {
  const day1 = new Date('2026-05-01T23:50:00Z');
  const day1Same = new Date('2026-05-01T23:59:00Z');
  const day2 = new Date('2026-05-02T00:05:00Z');
  const day4 = new Date('2026-05-04T12:00:00Z');

  assert.equal(computeNextStreak(3, day1, day1Same), 3);
  assert.equal(computeNextStreak(3, day1, day2), 4);
  assert.equal(computeNextStreak(3, day1, day4), 1);
});

test('applyModuleAndXpUpdate graduates only after all 6 islands and caps progress at 100%', () => {
  let state = { xp: 0, level: 'Beginner - Level 1', completedModules: [] };
  for (let i = 0; i < ALL_MODULES.length - 1; i++) {
    state = applyModuleAndXpUpdate(state, { xpGained: 20, completedModule: ALL_MODULES[i] });
    assert.equal(state.leveledUp, false);
    assert.ok(state.levelProgress > 0 && state.levelProgress < 100);
  }
  const grad = applyModuleAndXpUpdate(state, { xpGained: 50, completedModule: ALL_MODULES[ALL_MODULES.length - 1] });
  assert.equal(grad.leveledUp, true);
  assert.equal(grad.newTier, 'Intermediate');
  assert.equal(grad.completedModules.length, 0);
  assert.equal(grad.levelProgress, 0);
  assert.equal(grad.xp, 150);
});

test('serializePublicLeaderboardUser omits private email', () => {
  const serialized = serializePublicLeaderboardUser({
    _id: '507f1f77bcf86cd799439011',
    name: 'Diya',
    email: 'secret@example.com',
    avatar: 'panda',
    xp: 420,
    level: 'Beginner - Level 5',
  });
  assert.equal(serialized.email, undefined);
  assert.equal(serialized.id, '507f1f77bcf86cd799439011');
});
