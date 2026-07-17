// "Device Trust Verification" component of the Trusted Computing Platform.
// Each browser is issued an opaque device_id (stored in an httpOnly cookie,
// never in localStorage where it would be readable/tamperable by injected
// scripts). We bind sessions to that device_id and track a trust score that
// grows with receognized, successful logins and resets on suspicious activity.
const db = require('../db/database');

function getOrCreateDeviceRecord(userId, deviceId, userAgent) {
  const now = Date.now();
  const existing = db
    .prepare('SELECT * FROM trusted_devices WHERE user_id = ? AND device_id = ?')
    .get(userId, deviceId);

  if (existing) {
    db.prepare('UPDATE trusted_devices SET last_seen = ?, trust_score = MIN(100, trust_score + 5) WHERE id = ?').run(
      now,
      existing.id
    );
    return { ...existing, isNewDevice: false };
  }

  const result = db
    .prepare(
      'INSERT INTO trusted_devices (user_id, device_id, user_agent, trust_score, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(userId, deviceId, userAgent || 'unknown', 40, now, now);

  return {
    id: Number(result.lastInsertRowid),
    user_id: userId,
    device_id: deviceId,
    user_agent: userAgent,
    trust_score: 40,
    first_seen: now,
    last_seen: now,
    isNewDevice: true,
  };
}

module.exports = { getOrCreateDeviceRecord };
