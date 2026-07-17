// Session / device-identity middleware implementing "Trusted Login
// Validation" and "Secure Session Management" from the TCP requirement set.
const { verifyAccessToken } = require('../utils/tokens');
const { generateDeviceId } = require('../utils/crypto');

const DEVICE_COOKIE = 'device_id';
const ACCESS_COOKIE = 'access_token';

// Every visitor (authenticated or not) gets a stable opaque device identity
// bound to an httpOnly cookie, so it cannot be read or forged by page script.
function ensureDeviceId(req, res, next) {
  let deviceId = req.cookies[DEVICE_COOKIE];
  if (!deviceId) {
    deviceId = generateDeviceId();
    res.cookie(DEVICE_COOKIE, deviceId, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 365 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }
  req.deviceId = deviceId;
  next();
}

// Populates req.user if a valid, unexpired, correctly-signed access token is
// present. Does NOT reject the request - use requireAuth for that - so public
// routes can still render personalized-but-optional content.
function attachUser(req, res, next) {
  const token = req.cookies[ACCESS_COOKIE];
  if (!token) return next();
  try {
    const payload = verifyAccessToken(token);
    // Trusted login validation: the token's bound device must match this request's device.
    if (payload.deviceId !== req.deviceId) return next();
    req.user = { id: payload.sub, email: payload.email };
  } catch (err) {
    // expired / tampered / invalid signature - treat as anonymous
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  next();
}

module.exports = { ensureDeviceId, attachUser, requireAuth, DEVICE_COOKIE, ACCESS_COOKIE };
