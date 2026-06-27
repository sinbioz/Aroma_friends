'use strict';

const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
const COOKIE_NAME_GUEST = 'hl_guest';
const COOKIE_NAME_STAFF = 'hl_staff';
const TOKEN_TTL = '30d';

function sign(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: TOKEN_TTL });
}

function verify(token) {
  try { return jwt.verify(token, SECRET); }
  catch { return null; }
}

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax',
  // secure: true,  // включить, если деплой по HTTPS
  maxAge: 30 * 24 * 60 * 60 * 1000,
  path: '/',
};

function setGuestCookie(res, payload) {
  res.cookie(COOKIE_NAME_GUEST, sign(payload), COOKIE_OPTS);
}

function clearGuestCookie(res) {
  res.clearCookie(COOKIE_NAME_GUEST, { path: '/' });
}

function setStaffCookie(res, payload) {
  res.cookie(COOKIE_NAME_STAFF, sign(payload), COOKIE_OPTS);
}

function clearStaffCookie(res) {
  res.clearCookie(COOKIE_NAME_STAFF, { path: '/' });
}

function readGuest(req) {
  const t = req.cookies?.[COOKIE_NAME_GUEST];
  if (!t) return null;
  const p = verify(t);
  if (!p || p.kind !== 'guest') return null;
  return p;
}

function readStaff(req) {
  const t = req.cookies?.[COOKIE_NAME_STAFF];
  if (!t) return null;
  const p = verify(t);
  if (!p || (p.role !== 'master' && p.role !== 'admin')) return null;
  return p;
}

// ---------- Middleware ----------

function requireGuest(req, res, next) {
  const g = readGuest(req);
  if (!g) return res.status(401).json({ error: 'Не авторизован' });
  req.guest = g;
  next();
}

function requireMaster(req, res, next) {
  const s = readStaff(req);
  if (!s) return res.status(401).json({ error: 'Не авторизован' });
  if (s.role !== 'master' && s.role !== 'admin') {
    return res.status(403).json({ error: 'Доступ запрещён' });
  }
  req.staff = s;
  next();
}

function requireAdmin(req, res, next) {
  const s = readStaff(req);
  if (!s) return res.status(401).json({ error: 'Не авторизован' });
  if (s.role !== 'admin') return res.status(403).json({ error: 'Только для администратора' });
  req.staff = s;
  next();
}

module.exports = {
  setGuestCookie, clearGuestCookie, readGuest, requireGuest,
  setStaffCookie, clearStaffCookie, readStaff, requireMaster, requireAdmin,
};
