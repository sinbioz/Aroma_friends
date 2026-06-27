'use strict';

const express = require('express');
const db = require('../db');
const auth = require('../auth');
const { log } = require('../utils/logger');
const {
  normalizePhone, isValidPhone, isValidNickname, sanitizeString,
} = require('../utils/validate');

const router = express.Router();

/**
 * Вход / регистрация гостя.
 * Если по телефону профиль уже есть — ник должен совпадать (роль "пароля").
 * Если профиля нет — создаётся новый.
 */
router.post('/login', (req, res) => {
  const phoneRaw = req.body?.phone;
  const nick = sanitizeString(req.body?.nickname, 40);

  if (!isValidPhone(phoneRaw)) return res.status(400).json({ error: 'Некорректный номер телефона' });
  if (!isValidNickname(nick)) return res.status(400).json({ error: 'Ник должен быть от 2 до 40 символов' });

  const phone = normalizePhone(phoneRaw);
  const existing = db.prepare('SELECT * FROM guests WHERE phone = ?').get(phone);

  let guest;
  if (existing) {
    // ник должен совпадать (без учёта регистра)
    if (existing.nickname.toLowerCase() !== nick.toLowerCase()) {
      return res.status(401).json({ error: 'Неверный ник для этого номера' });
    }
    guest = existing;
  } else {
    const info = db.prepare(`
      INSERT INTO guests (phone, nickname) VALUES (?, ?)
    `).run(phone, nick);
    guest = db.prepare('SELECT * FROM guests WHERE id = ?').get(info.lastInsertRowid);
    log({
      actor_type: 'guest', actor_id: guest.id, actor_name: guest.nickname,
      action: 'Регистрация гостя', entity: 'guest', entity_id: guest.id,
      details: { phone },
    });

    // Автоматически создаём «посещение сегодня» — гость пришёл и зашёл
    db.prepare(`INSERT INTO visits (guest_id) VALUES (?)`).run(guest.id);
  }

  auth.setGuestCookie(res, { kind: 'guest', id: guest.id, nick: guest.nickname });
  res.json({ ok: true, guest: { id: guest.id, nickname: guest.nickname } });
});

router.post('/logout', (req, res) => {
  auth.clearGuestCookie(res);
  res.json({ ok: true });
});

/**
 * Текущий гость + его история.
 */
router.get('/me', auth.requireGuest, (req, res) => {
  const guest = db.prepare(`
    SELECT id, phone, nickname, created_at FROM guests WHERE id = ?
  `).get(req.guest.id);
  if (!guest) {
    auth.clearGuestCookie(res);
    return res.status(401).json({ error: 'Профиль не найден' });
  }

  const visits = db.prepare(`
    SELECT v.id, v.visit_date, v.mix_json, v.rating, v.comment, v.is_favorite,
           s.name AS staff_name
    FROM visits v
    LEFT JOIN staff s ON s.id = v.staff_id
    WHERE v.guest_id = ?
    ORDER BY v.visit_date DESC
  `).all(guest.id);

  res.json({
    guest: { id: guest.id, nickname: guest.nickname, phone: maskPhone(guest.phone) },
    visits: visits.map(v => ({
      ...v,
      mix: safeJSON(v.mix_json),
      is_favorite: !!v.is_favorite,
    })),
  });
});

/**
 * Гость оценивает посещение.
 */
router.post('/visits/:id/rate', auth.requireGuest, (req, res) => {
  const id = Number(req.params.id);
  const rating = Number(req.body?.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Оценка должна быть от 1 до 5' });
  }
  const visit = ensureOwnVisit(id, req.guest.id);
  if (!visit) return res.status(404).json({ error: 'Посещение не найдено' });

  db.prepare('UPDATE visits SET rating = ? WHERE id = ?').run(rating, id);
  log({
    actor_type: 'guest', actor_id: req.guest.id, actor_name: req.guest.nick,
    action: 'Оценил посещение', entity: 'visit', entity_id: id,
    details: { rating },
  });
  res.json({ ok: true });
});

/**
 * Гость пишет/обновляет комментарий.
 */
router.post('/visits/:id/comment', auth.requireGuest, (req, res) => {
  const id = Number(req.params.id);
  const comment = sanitizeString(req.body?.comment, 1000);
  const visit = ensureOwnVisit(id, req.guest.id);
  if (!visit) return res.status(404).json({ error: 'Посещение не найдено' });

  db.prepare('UPDATE visits SET comment = ? WHERE id = ?').run(comment, id);
  log({
    actor_type: 'guest', actor_id: req.guest.id, actor_name: req.guest.nick,
    action: 'Изменил комментарий', entity: 'visit', entity_id: id,
    details: { comment },
  });
  res.json({ ok: true });
});

/**
 * Гость ставит/снимает «сердечко» избранного.
 */
router.post('/visits/:id/favorite', auth.requireGuest, (req, res) => {
  const id = Number(req.params.id);
  const fav = req.body?.is_favorite ? 1 : 0;
  const visit = ensureOwnVisit(id, req.guest.id);
  if (!visit) return res.status(404).json({ error: 'Посещение не найдено' });

  db.prepare('UPDATE visits SET is_favorite = ? WHERE id = ?').run(fav, id);
  log({
    actor_type: 'guest', actor_id: req.guest.id, actor_name: req.guest.nick,
    action: fav ? 'Добавил в избранное' : 'Убрал из избранного',
    entity: 'visit', entity_id: id,
  });
  res.json({ ok: true, is_favorite: !!fav });
});

// ----- helpers -----
function ensureOwnVisit(id, guestId) {
  return db.prepare('SELECT id FROM visits WHERE id = ? AND guest_id = ?').get(id, guestId);
}
function safeJSON(s) { try { return JSON.parse(s || '[]'); } catch { return []; } }
function maskPhone(p) {
  if (!p) return '';
  const tail = p.slice(-4);
  return p.slice(0, -7) + '***' + tail;
}

module.exports = router;
