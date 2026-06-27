'use strict';

const ExcelJS = require('exceljs');
const db = require('../db');
const { normalizePhone } = require('./validate');

/**
 * Экспорт всей базы в Excel: листы Гости, Посещения, Сотрудники, Табаки.
 * @returns {Promise<Buffer>}
 */
async function exportAllToExcel() {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Hookah Lounge';
  wb.created = new Date();

  // ----- Гости -----
  const wsG = wb.addWorksheet('Гости');
  wsG.columns = [
    { header: 'ID', key: 'id', width: 6 },
    { header: 'Телефон', key: 'phone', width: 18 },
    { header: 'Ник', key: 'nickname', width: 24 },
    { header: 'Внутреннее имя', key: 'internal_name', width: 30 },
    { header: 'Дата создания', key: 'created_at', width: 22 },
  ];
  const guests = db.prepare('SELECT * FROM guests ORDER BY id').all();
  guests.forEach(g => wsG.addRow(g));
  wsG.getRow(1).font = { bold: true };

  // ----- Посещения -----
  const wsV = wb.addWorksheet('Посещения');
  wsV.columns = [
    { header: 'ID', key: 'id', width: 6 },
    { header: 'Гость (ник)', key: 'guest_nickname', width: 24 },
    { header: 'Телефон', key: 'phone', width: 18 },
    { header: 'Кальянщик', key: 'staff_name', width: 22 },
    { header: 'Дата', key: 'visit_date', width: 22 },
    { header: 'Микс', key: 'mix', width: 60 },
    { header: 'Оценка', key: 'rating', width: 8 },
    { header: 'Комментарий', key: 'comment', width: 40 },
    { header: 'Избранное', key: 'is_favorite', width: 10 },
  ];
  const visits = db.prepare(`
    SELECT v.id, v.visit_date, v.mix_json, v.rating, v.comment, v.is_favorite,
           g.nickname AS guest_nickname, g.phone,
           s.name AS staff_name
    FROM visits v
    JOIN guests g ON g.id = v.guest_id
    LEFT JOIN staff s ON s.id = v.staff_id
    ORDER BY v.visit_date DESC
  `).all();
  visits.forEach(v => {
    let mixText = '';
    try {
      const arr = JSON.parse(v.mix_json || '[]');
      mixText = arr.map(p => `${p.percent}% ${p.brand} ${p.name}`).join(' + ');
    } catch {}
    wsV.addRow({
      id: v.id,
      guest_nickname: v.guest_nickname,
      phone: v.phone,
      staff_name: v.staff_name || '',
      visit_date: v.visit_date,
      mix: mixText,
      rating: v.rating,
      comment: v.comment,
      is_favorite: v.is_favorite ? 'Да' : '',
    });
  });
  wsV.getRow(1).font = { bold: true };

  // ----- Сотрудники -----
  const wsS = wb.addWorksheet('Сотрудники');
  wsS.columns = [
    { header: 'ID', key: 'id', width: 6 },
    { header: 'Имя', key: 'name', width: 24 },
    { header: 'Роль', key: 'role', width: 14 },
    { header: 'Активен', key: 'active', width: 10 },
    { header: 'Дата создания', key: 'created_at', width: 22 },
  ];
  const staff = db.prepare('SELECT id, name, role, active, created_at FROM staff ORDER BY id').all();
  staff.forEach(s => wsS.addRow({ ...s, active: s.active ? 'Да' : 'Нет' }));
  wsS.getRow(1).font = { bold: true };

  // ----- Табаки -----
  const wsT = wb.addWorksheet('Табаки');
  wsT.columns = [
    { header: 'ID', key: 'id', width: 6 },
    { header: 'Бренд', key: 'brand', width: 16 },
    { header: 'Название', key: 'name', width: 36 },
  ];
  db.prepare('SELECT id, brand, name FROM tobaccos ORDER BY brand, name').all()
    .forEach(t => wsT.addRow(t));
  wsT.getRow(1).font = { bold: true };

  return await wb.xlsx.writeBuffer();
}

/**
 * Импорт гостей из Excel-файла.
 * Ожидается лист "Гости" со столбцами: Телефон, Ник, Внутреннее имя (необязательно).
 * Возвращает статистику.
 */
async function importGuestsFromExcel(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const ws = wb.getWorksheet('Гости') || wb.worksheets[0];
  if (!ws) throw new Error('В файле не найден лист с гостями');

  // Определяем колонки по заголовкам
  const headerRow = ws.getRow(1);
  const idx = {};
  headerRow.eachCell((cell, colNumber) => {
    const v = String(cell.value || '').trim().toLowerCase();
    if (v.includes('телеф')) idx.phone = colNumber;
    else if (v === 'ник' || v.includes('никнейм') || v.includes('nick')) idx.nickname = colNumber;
    else if (v.includes('внутрен')) idx.internal_name = colNumber;
  });

  if (!idx.phone || !idx.nickname) {
    throw new Error('В шапке должны быть столбцы "Телефон" и "Ник"');
  }

  const upsert = db.prepare(`
    INSERT INTO guests (phone, nickname, internal_name) VALUES (?, ?, ?)
    ON CONFLICT(phone) DO UPDATE SET
      nickname = excluded.nickname,
      internal_name = COALESCE(NULLIF(excluded.internal_name, ''), guests.internal_name)
  `);

  let imported = 0, skipped = 0;
  const tx = db.transaction(() => {
    for (let i = 2; i <= ws.rowCount; i++) {
      const row = ws.getRow(i);
      const phoneRaw = String(row.getCell(idx.phone).value ?? '').trim();
      const nick = String(row.getCell(idx.nickname).value ?? '').trim();
      const internal = idx.internal_name
        ? String(row.getCell(idx.internal_name).value ?? '').trim()
        : '';
      if (!phoneRaw || !nick) { skipped++; continue; }
      const phone = normalizePhone(phoneRaw);
      if (!phone) { skipped++; continue; }
      upsert.run(phone, nick, internal);
      imported++;
    }
  });
  tx();

  return { imported, skipped };
}

module.exports = { exportAllToExcel, importGuestsFromExcel };
