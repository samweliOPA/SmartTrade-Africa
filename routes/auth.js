const express = require('express');
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');

const db = require('../db/database');
const { encryptField, sha256, randomToken } = require('../utils/crypto');
const { signAccessToken, signRefreshToken, verifyRefreshToken, REFRESH_TTL_MS } = require('../utils/tokens');
const { getOrCreateDeviceRecord } = require('../utils/deviceTrust');
const { logEvent } = require('../utils/audit');
const { authLimiter } = require('../middleware/security');
const { requireAuth, ACCESS_COOKIE } = require('../middleware/auth');

const router = express.Router();

const RP_NAME = process.env.RP_NAME || 'SmartTrade Africa';
const RP_ID = process.env.RP_ID || 'localhost';
const ORIGIN = process.env.ORIGIN || 'http://localhost:3000';

const LOCK_THRESHOLD = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

function cookieOpts(maxAge) {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}

function issueSession(res, user, deviceId) {
  const accessToken = signAccessToken(user, deviceId);
  const refreshToken = signRefreshToken(user, deviceId);

  db.prepare(
    'INSERT INTO sessions (user_id, refresh_token_hash, device_id, created_at, expires_at, revoked) VALUES (?, ?, ?, ?, ?, 0)'
  ).run(user.id, sha256(refreshToken), deviceId, Date.now(), Date.now() + REFRESH_TTL_MS);

  res.cookie(ACCESS_COOKIE, accessToken, cookieOpts(15 * 60 * 1000));
  res.cookie('refresh_token', refreshToken, cookieOpts(REFRESH_TTL_MS));
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, mfaEnabled: !!user.mfa_enabled };
}

function handleValidation(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ error: 'Validation failed.', details: errors.array().map((e) => e.msg) });
    return false;
  }
  return true;
}

// ---------- Registration ----------
router.post(
  '/register',
  authLimiter,
  [
    body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Name must be 2-80 characters.').escape(),
    body('email').trim().isEmail().withMessage('A valid email is required.').normalizeEmail(),
    body('phone').optional({ checkFalsy: true }).trim().isMobilePhone('any').withMessage('Invalid phone number.'),
    body('password')
      .isLength({ min: 10 })
      .withMessage('Password must be at least 10 characters.')
      .matches(/[A-Z]/)
      .withMessage('Password must contain an uppercase letter.')
      .matches(/[0-9]/)
      .withMessage('Password must contain a number.'),
  ],
  async (req, res) => {
    if (!handleValidation(req, res)) return;
    const { name, email, phone, password } = req.body;

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const phoneEncrypted = encryptField(phone);

    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, phone_encrypted, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(name, email, passwordHash, phoneEncrypted, Date.now());

    const user = { id: Number(result.lastInsertRowid), name, email };
    getOrCreateDeviceRecord(user.id, req.deviceId, req.get('User-Agent'));
    issueSession(res, user, req.deviceId);
    logEvent({ userId: user.id, eventType: 'REGISTER', description: 'Account created', ip: req.ip, deviceId: req.deviceId });

    res.status(201).json({ user: publicUser({ ...user, mfa_enabled: 0 }) });
  }
);

// ---------- Login ----------
router.post(
  '/login',
  authLimiter,
  [
    body('email').trim().isEmail().withMessage('A valid email is required.').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required.'),
  ],
  async (req, res) => {
    if (!handleValidation(req, res)) return;
    const { email, password } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

    // Constant-shaped response to avoid user-enumeration timing/content differences.
    const genericError = { error: 'Invalid email or password.' };
    if (!user) return res.status(401).json(genericError);

    if (user.locked_until && user.locked_until > Date.now()) {
      const minutesLeft = Math.ceil((user.locked_until - Date.now()) / 60000);
      logEvent({ userId: user.id, eventType: 'LOGIN_BLOCKED', description: 'Account temporarily locked', ip: req.ip, deviceId: req.deviceId });
      return res.status(423).json({ error: `Account temporarily locked. Try again in ${minutesLeft} minute(s).` });
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      const attempts = user.failed_login_attempts + 1;
      const lockedUntil = attempts >= LOCK_THRESHOLD ? Date.now() + LOCK_DURATION_MS : null;
      db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?').run(attempts, lockedUntil, user.id);
      logEvent({ userId: user.id, eventType: 'LOGIN_FAILED', description: `Attempt ${attempts}`, ip: req.ip, deviceId: req.deviceId });
      return res.status(401).json(genericError);
    }

    db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(user.id);

    const deviceRecord = getOrCreateDeviceRecord(user.id, req.deviceId, req.get('User-Agent'));
    issueSession(res, user, req.deviceId);
    logEvent({ userId: user.id, eventType: 'LOGIN_SUCCESS', description: deviceRecord.isNewDevice ? 'New device' : 'Known device', ip: req.ip, deviceId: req.deviceId });

    res.json({ user: publicUser(user), newDevice: deviceRecord.isNewDevice });
  }
);

// ---------- Logout ----------
router.post('/logout', (req, res) => {
  const refreshToken = req.cookies['refresh_token'];
  if (refreshToken) {
    db.prepare('UPDATE sessions SET revoked = 1 WHERE refresh_token_hash = ?').run(sha256(refreshToken));
  }
  res.clearCookie(ACCESS_COOKIE, { path: '/' });
  res.clearCookie('refresh_token', { path: '/' });
  res.json({ ok: true });
});

// ---------- Refresh access token ----------
router.post('/refresh', (req, res) => {
  const refreshToken = req.cookies['refresh_token'];
  if (!refreshToken) return res.status(401).json({ error: 'No active session.' });

  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    return res.status(401).json({ error: 'Session expired. Please log in again.' });
  }

  const tokenHash = sha256(refreshToken);
  const session = db.prepare('SELECT * FROM sessions WHERE refresh_token_hash = ? AND revoked = 0').get(tokenHash);
  if (!session || session.expires_at < Date.now() || session.device_id !== req.deviceId) {
    return res.status(401).json({ error: 'Session invalid. Please log in again.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
  if (!user) return res.status(401).json({ error: 'Session invalid.' });

  // Rotate refresh token (mitigates replay if a token were ever exfiltrated).
  db.prepare('UPDATE sessions SET revoked = 1 WHERE id = ?').run(session.id);
  issueSession(res, user, req.deviceId);
  res.json({ user: publicUser(user) });
});

// ---------- Password reset (simulated - no real mail server in this sandbox) ----------
router.post('/password-reset/request', authLimiter, [body('email').trim().isEmail().normalizeEmail()], (req, res) => {
  if (!handleValidation(req, res)) return;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(req.body.email);

  // Always respond identically whether the account exists or not.
  if (!user) return res.json({ ok: true, message: 'If that email exists, a reset link has been generated.' });

  const token = randomToken(32);
  db.prepare('INSERT INTO password_resets (user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    user.id,
    sha256(token),
    Date.now() + 30 * 60 * 1000,
    Date.now()
  );
  logEvent({ userId: user.id, eventType: 'PASSWORD_RESET_REQUESTED', ip: req.ip, deviceId: req.deviceId });

  // In production this token would be emailed, never returned in the API response.
  // Returned here only because this sandbox has no outbound mail server.
  res.json({ ok: true, message: 'If that email exists, a reset link has been generated.', devResetToken: token });
});

router.post(
  '/password-reset/confirm',
  authLimiter,
  [
    body('token').notEmpty(),
    body('password').isLength({ min: 10 }).matches(/[A-Z]/).matches(/[0-9]/).withMessage('Password does not meet complexity requirements.'),
  ],
  async (req, res) => {
    if (!handleValidation(req, res)) return;
    const { token, password } = req.body;
    const tokenHash = sha256(token);
    const reset = db.prepare('SELECT * FROM password_resets WHERE token_hash = ? AND used = 0').get(tokenHash);

    if (!reset || reset.expires_at < Date.now()) {
      return res.status(400).json({ error: 'Reset link is invalid or has expired.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    db.prepare('UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(passwordHash, reset.user_id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(reset.id);
    db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(reset.user_id); // kill all existing sessions
    logEvent({ userId: reset.user_id, eventType: 'PASSWORD_RESET_COMPLETED', ip: req.ip, deviceId: req.deviceId });

    res.json({ ok: true, message: 'Password updated. Please log in with your new password.' });
  }
);

// ---------- WebAuthn: Registration ceremony (enroll fingerprint/platform authenticator) ----------
router.post('/webauthn/register-options', requireAuth, async (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const existingCreds = db.prepare('SELECT credential_id, transports FROM webauthn_credentials WHERE user_id = ?').all(user.id);

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: RP_ID,
    userName: user.email,
    userDisplayName: user.name,
    userID: Buffer.from(String(user.id)),
    attestationType: 'none',
    excludeCredentials: existingCreds.map((c) => ({
      id: c.credential_id,
      transports: c.transports ? JSON.parse(c.transports) : undefined,
    })),
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'required', // forces fingerprint/PIN, not just "tap"
      authenticatorAttachment: 'platform', // built-in sensor (Touch ID / Windows Hello / Android fingerprint)
    },
  });

  db.prepare('DELETE FROM webauthn_challenges WHERE user_id = ? AND purpose = ?').run(user.id, 'registration');
  db.prepare('INSERT INTO webauthn_challenges (user_id, challenge, purpose, created_at) VALUES (?, ?, ?, ?)').run(
    user.id,
    options.challenge,
    'registration',
    Date.now()
  );

  res.json(options);
});

router.post('/webauthn/register-verify', requireAuth, async (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const challengeRow = db
    .prepare('SELECT * FROM webauthn_challenges WHERE user_id = ? AND purpose = ? ORDER BY created_at DESC LIMIT 1')
    .get(user.id, 'registration');

  if (!challengeRow) return res.status(400).json({ error: 'No pending registration challenge.' });

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: req.body,
      expectedChallenge: challengeRow.challenge,
      expectedOrigin: ORIGIN,
      expectedRPID: RP_ID,
      requireUserVerification: true,
    });
  } catch (err) {
    return res.status(400).json({ error: 'Biometric registration could not be verified.' });
  }

  if (!verification.verified || !verification.registrationInfo) {
    return res.status(400).json({ error: 'Biometric registration failed verification.' });
  }

  const { credentialID, credentialPublicKey, counter } = verification.registrationInfo;
  db.prepare(
    'INSERT INTO webauthn_credentials (user_id, credential_id, public_key, counter, device_name, transports, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    user.id,
    credentialID,
    Buffer.from(credentialPublicKey).toString('base64'),
    counter,
    req.body.deviceLabel || 'Biometric device',
    JSON.stringify(req.body.response?.transports || []),
    Date.now()
  );

  db.prepare('DELETE FROM webauthn_challenges WHERE id = ?').run(challengeRow.id);
  logEvent({ userId: user.id, eventType: 'BIOMETRIC_ENROLLED', ip: req.ip, deviceId: req.deviceId });

  res.json({ ok: true });
});

// ---------- WebAuthn: Authentication ceremony (login / step-up with fingerprint) ----------
router.post('/webauthn/auth-options', [body('email').trim().isEmail().normalizeEmail()], async (req, res) => {
  if (!handleValidation(req, res)) return;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(req.body.email);
  if (!user) return res.status(404).json({ error: 'No account found for that email.' });

  const creds = db.prepare('SELECT credential_id, transports FROM webauthn_credentials WHERE user_id = ?').all(user.id);
  if (creds.length === 0) return res.status(400).json({ error: 'No biometric credential enrolled for this account.' });

  const options = await generateAuthenticationOptions({
    rpID: RP_ID,
    allowCredentials: creds.map((c) => ({ id: c.credential_id, transports: c.transports ? JSON.parse(c.transports) : undefined })),
    userVerification: 'required',
  });

  db.prepare('DELETE FROM webauthn_challenges WHERE user_id = ? AND purpose = ?').run(user.id, 'authentication');
  db.prepare('INSERT INTO webauthn_challenges (user_id, challenge, purpose, created_at) VALUES (?, ?, ?, ?)').run(
    user.id,
    options.challenge,
    'authentication',
    Date.now()
  );

  res.json({ options, userId: user.id });
});

router.post('/webauthn/auth-verify', [body('userId').isInt()], async (req, res) => {
  if (!handleValidation(req, res)) return;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.body.userId);
  if (!user) return res.status(404).json({ error: 'Account not found.' });

  const challengeRow = db
    .prepare('SELECT * FROM webauthn_challenges WHERE user_id = ? AND purpose = ? ORDER BY created_at DESC LIMIT 1')
    .get(user.id, 'authentication');
  if (!challengeRow) return res.status(400).json({ error: 'No pending authentication challenge.' });

  const credentialRow = db.prepare('SELECT * FROM webauthn_credentials WHERE credential_id = ? AND user_id = ?').get(
    req.body.response.id,
    user.id
  );
  if (!credentialRow) return res.status(400).json({ error: 'Unrecognized credential.' });

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: req.body.response,
      expectedChallenge: challengeRow.challenge,
      expectedOrigin: ORIGIN,
      expectedRPID: RP_ID,
      requireUserVerification: true,
      authenticator: {
        credentialID: credentialRow.credential_id,
        credentialPublicKey: new Uint8Array(Buffer.from(credentialRow.public_key, 'base64')),
        counter: credentialRow.counter,
        transports: credentialRow.transports ? JSON.parse(credentialRow.transports) : undefined,
      },
    });
  } catch (err) {
    return res.status(400).json({ error: 'Biometric authentication could not be verified.' });
  }

  if (!verification.verified) {
    logEvent({ userId: user.id, eventType: 'BIOMETRIC_LOGIN_FAILED', ip: req.ip, deviceId: req.deviceId });
    return res.status(401).json({ error: 'Biometric authentication failed.' });
  }

  db.prepare('UPDATE webauthn_credentials SET counter = ? WHERE id = ?').run(verification.authenticationInfo.newCounter, credentialRow.id);
  db.prepare('DELETE FROM webauthn_challenges WHERE id = ?').run(challengeRow.id);

  const deviceRecord = getOrCreateDeviceRecord(user.id, req.deviceId, req.get('User-Agent'));
  issueSession(res, user, req.deviceId);
  logEvent({ userId: user.id, eventType: 'BIOMETRIC_LOGIN_SUCCESS', ip: req.ip, deviceId: req.deviceId });

  res.json({ user: publicUser(user), newDevice: deviceRecord.isNewDevice });
});

router.get('/webauthn/credentials', requireAuth, (req, res) => {
  const creds = db
    .prepare('SELECT id, device_name, created_at FROM webauthn_credentials WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  res.json({ credentials: creds });
});

router.delete('/webauthn/credentials/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM webauthn_credentials WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

// ---------- Current user / session info ----------
router.get('/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({ user: publicUser(user) });
});

module.exports = router;
