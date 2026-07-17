// JWT issuance and verification - the "Secure Token Handling" and
// "Trusted Login Validation" components of the TCP layer.
// Access tokens are short-lived and carry no secrets; refresh tokens are
// long-lived, rotated on every use, and only ever stored server-side as a
// SHA-256 hash (see utils/crypto.js) so a DB dump cannot be replayed.
const jwt = require('jsonwebtoken');

const ACCESS_TTL = '15m';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function signAccessToken(user, deviceId) {
  return jwt.sign(
    { sub: user.id, email: user.email, deviceId },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: ACCESS_TTL, issuer: 'smarttrade-africa', audience: 'smarttrade-clients' }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, process.env.JWT_ACCESS_SECRET, {
    issuer: 'smarttrade-africa',
    audience: 'smarttrade-clients',
  });
}

function signRefreshToken(user, deviceId) {
  return jwt.sign(
    { sub: user.id, deviceId, type: 'refresh' },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: Math.floor(REFRESH_TTL_MS / 1000), issuer: 'smarttrade-africa' }
  );
}

function verifyRefreshToken(token) {
  return jwt.verify(token, process.env.JWT_REFRESH_SECRET, { issuer: 'smarttrade-africa' });
}

module.exports = { signAccessToken, verifyAccessToken, signRefreshToken, verifyRefreshToken, REFRESH_TTL_MS };
