// Central audit trail - supports the "Trust Management" requirement to make
// security-relevant events (logins, new devices, payments) observable rather
// than silent, which is what real trust-management frameworks require.
const db = require('../db/database');

function logEvent({ userId = null, eventType, description = '', ip = '', deviceId = '' }) {
  db.prepare(
    'INSERT INTO audit_log (user_id, event_type, description, ip, device_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(userId, eventType, description, ip, deviceId, Date.now());
}

function recentEventsForUser(userId, limit = 20) {
  return db
    .prepare('SELECT * FROM audit_log WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(userId, limit);
}

module.exports = { logEvent, recentEventsForUser };
