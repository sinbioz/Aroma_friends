'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const auth = require('../auth');
const { log } = require('../utils/logger');
const { sanitizeString } = require('../utils/validate');

const router = express.Router();

/**
 * Список активных кальянных мастеров — для выбора смены на входе.
 * Доступен публично (без пароля) — это просто список имён.
 */
router.get('/masters', (req, res) => {
  const rows = db.prepare(`
    SELECT id, name FROM staff WHERE role = 'master' AND active = 1 ORDER BY name
  `).all();
  res.json(rows);
});

/**
 * Вход мастера: выбирает себя из списка. По умолчанию у мастеров нет пароля.
 * Если у мастера задан пароль (через админку) — нужно передать его.
 */
router.post('/login-master', (req, res) => {
  const id = Number(req.body?.id);
  const password = String(req.body?.password || '');
  const staff = db.prepare(`SELECT * FROM staff WHERE id = ? AND active = 1`).get(id);
  if (!staff || staff.role !== 'master') return res.status(404).json({ error: 'Мастер не найден' });
  if (staff.password_hash) {
    if (!bcrypt.compareSync(password, staff.password_hash)) {
      return res.status(401).json({ error: 'Неверный пароль' });
    }
  }
  auth.setStaffCookie(res, { kind: 'staff', id: staff.id, name: staff.name, role: 'master' });
  log({
    actor_type: 'master', actor_id: staff.id, actor_name: staff.name,
    action: 'Вход в смену',
  });
  res.json({ ok: true, staff: { id: staff.id, name: staff.name, role: 'master' } });
});

/**
 * Вход админа: имя + пароль.
 */
router.post('/login-admin', (req, res) => {
  const name = sanitizeString(req.body?.name, 60);
  const password = String(req.body?.password || '');
  // Если имя не указано — пробуем первого активного админа (упрощённый вход)
  const admin = name
    ? db.prepare(`SELECT * FROM staff WHERE name = ? AND role = 'admin' AND active = 1`).get(name)
    : db.prepare(`SELECT * FROM staff WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1`).get();
  if (!admin) return res.status(404).json({ error: 'Администратор не найден' });
  if (!admin.password_hash || !bcrypt.compareSync(password, admin.password_hash)) {
    return res.status(401).json({ error: 'Неверный пароль' });
  }
  auth.setStaffCookie(res, { kind: 'staff', id: admin.id, name: admin.name, role: 'admin' });
  log({
    actor_type: 'admin', actor_id: admin.id, actor_name: admin.name,
    action: 'Вход в админ-панель',
  });
  res.json({ ok: true, staff: { id: admin.id, name: admin.name, role: 'admin' } });
});

router.post('/logout', (req, res) => {
  auth.clearStaffCookie(res);
  res.json({ ok: true });
});

router.get('/me', auth.requireMaster, (req, res) => {
  res.json({ staff: req.staff });
});

// ============================================================================
// Доступ к данным гостей и посещений (для мастера и админа)
// ============================================================================

/**
 * Список гостей с поиском по нику или телефону, последнее посещение и счётчик.
 */
router.get('/guests', auth.requireMaster, (req, res) => {
  const q = String(req.query.q || '').trim();
  const params = [];
  let where = '';
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    where = `WHERE LOWER(g.nickname) LIKE ? OR g.phone LIKE ? OR LOWER(g.internal_name) LIKE ?`;
    params.push(like, `%${q}%`, like);
  }
  const rows = db.prepare(`
    SELECT g.id, g.phone, g.nickname, g.internal_name, g.created_at,
           (SELECT COUNT(*) FROM visits v WHERE v.guest_id = g.id) AS visits_count,
           (SELECT MAX(v.visit_date) FROM visits v WHERE v.guest_id = g.id) AS last_visit
    FROM guests g
    ${where}
    ORDER BY (last_visit IS NULL), last_visit DESC, g.id DESC
    LIMIT 500
  `).all(...params);
  res.json(rows);
});

/**
 * Полная карточка гостя (для мастера/админа).
 */
router.get('/guests/:id', auth.requireMaster, (req, res) => {
  const id = Number(req.params.id);
  const guest = db.prepare(`SELECT * FROM guests WHERE id = ?`).get(id);
  if (!guest) return res.status(404).json({ error: 'Гость не найден' });

  const visits = db.prepare(`
    SELECT v.id, v.visit_date, v.mix_json, v.rating, v.comment, v.is_favorite,
           s.name AS staff_name, s.id AS staff_id
    FROM visits v
    LEFT JOIN staff s ON s.id = v.staff_id
    WHERE v.guest_id = ?
    ORDER BY v.visit_date DESC
  `).all(id);

  res.json({
    guest,
    visits: visits.map(v => ({
      ...v,
      mix: safeJSON(v.mix_json),
      is_favorite: !!v.is_favorite,
    })),
  });
});

/**
 * Мастер обновляет внутреннее имя гостя.
 */
router.patch('/guests/:id/internal-name', auth.requireMaster, (req, res) => {
  const id = Number(req.params.id);
  const internal = sanitizeString(req.body?.internal_name, 100);
  const result = db.prepare(`UPDATE guests SET internal_name = ? WHERE id = ?`).run(internal, id);
  if (result.changes === 0) return res.status(404).json({ error: 'Гость не найден' });
  log({
    actor_type: req.staff.role, actor_id: req.staff.id, actor_name: req.staff.name,
    action: 'Изменено внутреннее имя гостя', entity: 'guest', entity_id: id,
    details: { internal_name: internal },
  });
  res.json({ ok: true });
});

/**
 * Создать «посещение» — обычно создаётся автоматически при логине гостя.
 * Эндпоинт нужен, если мастер хочет вручную добавить запись.
 */
router.post('/guests/:id/visits', auth.requireMaster, (req, res) => {
  const guestId = Number(req.params.id);
  const guest = db.prepare(`SELECT id FROM guests WHERE id = ?`).get(guestId);
  if (!guest) return res.status(404).json({ error: 'Гость не найден' });
  const info = db.prepare(`
    INSERT INTO visits (guest_id, staff_id) VALUES (?, ?)
  `).run(guestId, req.staff.id);
  log({
    actor_type: req.staff.role, actor_id: req.staff.id, actor_name: req.staff.name,
    action: 'Добавлено посещение', entity: 'visit', entity_id: info.lastInsertRowid,
    details: { guest_id: guestId },
  });
  res.json({ ok: true, id: info.lastInsertRowid });
});

/**
 * Мастер записывает / обновляет состав микса для посещения.
 * Тело: { mix: [{ tobacco_id, brand, name, percent }, ...] }
 * Проценты должны суммироваться в 100.
 */
router.patch('/visits/:id/mix', auth.requireMaster, (req, res) => {
  const id = Number(req.params.id);
  const mix = Array.isArray(req.body?.mix) ? req.body.mix : null;
  if (!mix || mix.length === 0) return res.status(400).json({ error: 'Микс пуст' });

  const cleaned = [];
  let total = 0;
  for (const p of mix) {
    const tid = Number(p.tobacco_id);
    const percent = Number(p.percent);
    if (!Number.isInteger(tid) || !Number.isFinite(percent) || percent <= 0 || percent > 100) {
      return res.status(400).json({ error: 'Некорректный состав микса' });
    }
    const t = db.prepare(`SELECT id, brand, name FROM tobaccos WHERE id = ?`).get(tid);
    if (!t) return res.status(400).json({ error: 'Табак не найден: id=' + tid });
    cleaned.push({ tobacco_id: t.id, brand: t.brand, name: t.name, percent: Math.round(percent) });
    total += Math.round(percent);
  }
  if (total !== 100) return res.status(400).json({ error: 'Сумма процентов должна быть равна 100. Сейчас: ' + total });

  const visit = db.prepare(`SELECT id, guest_id FROM visits WHERE id = ?`).get(id);
  if (!visit) return res.status(404).json({ error: 'Посещение не найдено' });

  db.prepare(`UPDATE visits SET mix_json = ?, staff_id = ? WHERE id = ?`)
    .run(JSON.stringify(cleaned), req.staff.id, id);

  log({
    actor_type: req.staff.role, actor_id: req.staff.id, actor_name: req.staff.name,
    action: 'Записан микс', entity: 'visit', entity_id: id,
    details: { mix: cleaned },
  });
  res.json({ ok: true });
});

// helpers
function safeJSON(s) { try { return JSON.parse(s || '[]'); } catch { return []; } }

module.exports = router;
