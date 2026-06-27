// Админ-панель.

(async function () {
  await HL.loadPublicSettings();
  HL.el('#lounge-name').textContent = HL.settings.lounge_name || 'Кальянная';

  // Уже залогинены?
  try {
    const me = await HL.api('/api/staff/me');
    if (me.staff && me.staff.role === 'admin') { enterAdmin(me.staff); }
    else { showLogin(); }
  } catch { showLogin(); }

  HL.el('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = HL.el('#admin-name').value.trim();
    const password = HL.el('#admin-pwd').value;
    try {
      const r = await HL.api('/api/staff/login-admin', { method: 'POST', body: { name, password } });
      enterAdmin(r.staff);
    } catch (err) { HL.err(err.message); }
  });

  HL.el('#logout-btn').addEventListener('click', async () => {
    await HL.api('/api/staff/logout', { method: 'POST' });
    location.reload();
  });

  function showLogin() {
    HL.el('#login-view').classList.remove('hidden');
    HL.el('#app-view').classList.add('hidden');
  }

  function enterAdmin(staff) {
    HL.el('#login-view').classList.add('hidden');
    HL.el('#app-view').classList.remove('hidden');
    HL.el('#logout-btn').classList.remove('hidden');
    const chip = HL.el('#user-chip');
    chip.classList.remove('hidden');
    chip.textContent = 'Админ: ' + staff.name;

    HL.els('.tab').forEach(t => {
      t.addEventListener('click', () => switchTab(t.dataset.tab));
    });
    switchTab('dash');
  }

  function switchTab(name) {
    HL.els('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    HL.els('.tab-content').forEach(c => c.classList.add('hidden'));
    const el = HL.el('#tab-' + name);
    el.classList.remove('hidden');
    if (name === 'dash') renderDash(el);
    else if (name === 'guests') renderGuests(el);
    else if (name === 'staff') renderStaff(el);
    else if (name === 'logs') renderLogs(el);
    else if (name === 'data') renderData(el);
    else if (name === 'settings') renderSettings(el);
  }

  // ==========================================================================
  // СВОДКА
  // ==========================================================================
  async function renderDash(root) {
    root.innerHTML = '<div class="card"><p class="muted">Загрузка…</p></div>';
    let s;
    try { s = await HL.api('/api/admin/stats'); }
    catch (e) { root.innerHTML = ''; root.appendChild(HL.h('div', { class: 'card' }, 'Ошибка: ' + e.message)); return; }

    root.innerHTML = '';
    root.appendChild(HL.h('div', { class: 'grid cols-4' }, [
      stat(s.totals.guests, 'Гостей'),
      stat(s.totals.visits, 'Посещений'),
      stat(s.totals.today, 'Сегодня'),
      stat(s.totals.week, 'За неделю'),
      stat(s.totals.avg_rating ?? '—', 'Средняя оценка'),
      stat(s.totals.tobaccos, 'Табаков'),
    ]));

    const masterCard = HL.h('div', { class: 'card', style: { marginTop: '14px' } }, [
      HL.h('h2', {}, 'Кальянщики'),
    ]);
    if (!s.masters.length) {
      masterCard.appendChild(HL.h('p', { class: 'muted' }, 'Мастеров пока нет.'));
    } else {
      const table = HL.h('table', { class: 't' }, [
        HL.h('thead', {}, HL.h('tr', {}, [
          HL.h('th', {}, 'Имя'),
          HL.h('th', {}, 'Посещений'),
          HL.h('th', {}, 'Средняя оценка'),
          HL.h('th', {}, ''),
        ])),
      ]);
      const tbody = HL.h('tbody');
      for (const m of s.masters) {
        const tr = HL.h('tr', {}, [
          HL.h('td', {}, m.name),
          HL.h('td', {}, String(m.visits_count)),
          HL.h('td', {}, m.avg_rating != null ? String(m.avg_rating) : '—'),
          HL.h('td', {}, HL.h('button', {
            class: 'btn small ghost',
            onClick: () => openMasterStats(m.id, m.name)
          }, 'Детали')),
        ]);
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      masterCard.appendChild(table);
    }
    root.appendChild(masterCard);
  }

  function stat(value, label) {
    return HL.h('div', { class: 'stat' }, [
      HL.h('div', { class: 'v' }, String(value)),
      HL.h('div', { class: 'l' }, label),
    ]);
  }

  async function openMasterStats(id, name) {
    let data;
    try { data = await HL.api('/api/admin/staff/' + id + '/stats'); }
    catch (e) { HL.err(e.message); return; }
    const root = HL.el('#tab-dash');
    root.innerHTML = '';

    root.appendChild(HL.h('div', { class: 'card' }, [
      HL.h('div', { class: 'row between' }, [
        HL.h('h2', { style: { margin: 0 } }, 'Статистика: ' + name),
        HL.h('button', { class: 'btn ghost small', onClick: () => renderDash(root) }, '← Назад'),
      ]),
      HL.h('p', { class: 'muted' }, 'Всего посещений в смену этого мастера: ' + data.visits.length),
    ]));

    if (!data.visits.length) return;

    for (const v of data.visits) {
      const card = HL.h('div', { class: 'card visit' }, [
        HL.h('div', { class: 'visit-head' }, [
          HL.h('div', {}, [
            HL.h('div', { class: 'visit-date' }, HL.fmtDate(v.visit_date)),
            HL.h('div', { class: 'visit-master' }, 'Гость: ' + v.nickname + ' · ' + v.phone),
          ]),
          v.rating ? HL.h('span', { class: 'badge warn' }, '★ ' + v.rating) : null,
        ]),
        v.mix.length ? mixList(v.mix) : null,
        v.comment ? HL.h('div', { class: 'badge', style: { display: 'block', padding: '10px' } }, '«' + v.comment + '»') : null,
      ]);
      root.appendChild(card);
    }
  }

  function mixList(mix) {
    return HL.h('div', { class: 'mix-list' },
      mix.map(p => HL.h('div', { class: 'mix-row' }, [
        HL.h('span', { class: 'mix-percent' }, p.percent + '%'),
        HL.h('div', {}, [
          HL.h('div', {}, p.name),
          HL.h('div', { class: 'mix-brand' }, p.brand),
        ]),
      ]))
    );
  }

  // ==========================================================================
  // ГОСТИ
  // ==========================================================================
  async function renderGuests(root) {
    root.innerHTML = '';
    const head = HL.h('div', { class: 'card' }, [
      HL.h('h2', { style: { margin: 0 } }, 'Гости'),
      HL.h('div', { class: 'field', style: { marginTop: '10px', marginBottom: 0 } }, [
        HL.h('input', { class: 'input', id: 'g-search', type: 'text', placeholder: 'Поиск по нику, телефону, имени…' }),
      ]),
    ]);
    root.appendChild(head);

    const listBox = HL.h('div', { class: 'grid cols-2', style: { marginTop: '14px' } });
    root.appendChild(listBox);

    const detail = HL.h('div', { id: 'g-detail', style: { marginTop: '14px' } });
    root.appendChild(detail);

    async function load(q = '') {
      listBox.innerHTML = '';
      let guests;
      try { guests = await HL.api('/api/staff/guests?q=' + encodeURIComponent(q)); }
      catch (e) { HL.err(e.message); return; }
      if (!guests.length) {
        listBox.appendChild(HL.h('div', { class: 'muted center', style: { gridColumn: '1 / -1' } }, 'Гостей не найдено.'));
        return;
      }
      for (const g of guests) {
        const card = HL.h('div', { class: 'card', style: { cursor: 'pointer' } }, [
          HL.h('div', { class: 'row between' }, [
            HL.h('div', {}, [
              HL.h('div', { class: 'gradient-text', style: { fontWeight: 700 } }, g.nickname),
              HL.h('div', { class: 'muted', style: { fontSize: '12px' } }, g.phone),
              g.internal_name ? HL.h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '2px' } }, '👤 ' + g.internal_name) : null,
            ]),
            HL.h('div', { class: 'center' }, [
              HL.h('div', { class: 'badge accent' }, g.visits_count + ' визитов'),
              g.last_visit ? HL.h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '4px' } }, HL.fmtDateOnly(g.last_visit)) : null,
            ]),
          ]),
        ]);
        card.addEventListener('click', () => openGuest(g.id));
        listBox.appendChild(card);
      }
    }

    async function openGuest(id) {
      detail.innerHTML = '';
      let data;
      try { data = await HL.api('/api/staff/guests/' + id); }
      catch (e) { HL.err(e.message); return; }
      const g = data.guest;
      const inner = HL.h('div', { class: 'card' }, [
        HL.h('div', { class: 'row between' }, [
          HL.h('h2', { class: 'gradient-text', style: { margin: 0 } }, g.nickname),
          HL.h('button', { class: 'btn ghost small', onClick: () => { detail.innerHTML = ''; } }, '× Закрыть'),
        ]),
        HL.h('div', { class: 'muted', style: { fontSize: '13px' } }, g.phone),
        HL.h('div', { class: 'field', style: { marginTop: '10px' } }, [
          HL.h('label', {}, 'Внутреннее имя'),
          (() => {
            const inp = HL.h('input', { class: 'input', type: 'text' });
            inp.value = g.internal_name || '';
            let t;
            inp.addEventListener('input', () => {
              clearTimeout(t);
              t = setTimeout(async () => {
                try { await HL.api(`/api/staff/guests/${id}/internal-name`, { method: 'PATCH', body: { internal_name: inp.value } }); }
                catch (e) { HL.err(e.message); }
              }, 500);
            });
            return inp;
          })(),
        ]),
        HL.h('div', { class: 'divider' }),
        HL.h('h3', { style: { margin: 0 } }, 'История посещений'),
      ]);
      detail.appendChild(inner);

      if (!data.visits.length) {
        detail.appendChild(HL.h('div', { class: 'muted', style: { padding: '10px' } }, 'Посещений нет.'));
        return;
      }
      for (const v of data.visits) {
        detail.appendChild(HL.h('div', { class: 'card visit' }, [
          HL.h('div', { class: 'visit-head' }, [
            HL.h('div', {}, [
              HL.h('div', { class: 'visit-date' }, HL.fmtDate(v.visit_date)),
              HL.h('div', { class: 'visit-master' }, 'Мастер: ' + (v.staff_name || '—')),
            ]),
            HL.h('div', { class: 'row' }, [
              v.is_favorite ? HL.h('span', { class: 'heart-btn on' }, '♥ Избранное') : null,
              v.rating ? HL.h('span', { class: 'badge warn' }, '★ ' + v.rating) : HL.h('span', { class: 'badge' }, 'Без оценки'),
            ]),
          ]),
          v.mix.length ? mixList(v.mix) : HL.h('div', { class: 'muted', style: { fontSize: '13px' } }, 'Микс не записан'),
          v.comment ? HL.h('div', { class: 'badge', style: { display: 'block', padding: '10px', marginTop: '6px' } }, '«' + v.comment + '»') : null,
        ]));
      }
    }

    let t;
    HL.el('#g-search').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => load(e.target.value.trim()), 250);
    });
    load();
  }

  // ==========================================================================
  // СОТРУДНИКИ
  // ==========================================================================
  async function renderStaff(root) {
    root.innerHTML = '';

    const addCard = HL.h('div', { class: 'card' }, [
      HL.h('h2', {}, 'Добавить сотрудника'),
      HL.h('div', { class: 'grid cols-3' }, [
        HL.h('div', { class: 'field' }, [HL.h('label', {}, 'Имя'), HL.h('input', { class: 'input', id: 'st-name', type: 'text' })]),
        HL.h('div', { class: 'field' }, [
          HL.h('label', {}, 'Роль'),
          (() => {
            const s = HL.h('select', { id: 'st-role' });
            s.appendChild(HL.h('option', { value: 'master' }, 'Кальянный мастер'));
            s.appendChild(HL.h('option', { value: 'admin' }, 'Администратор'));
            return s;
          })(),
        ]),
        HL.h('div', { class: 'field' }, [
          HL.h('label', {}, 'Пароль (для админа — обязателен)'),
          HL.h('input', { class: 'input', id: 'st-pwd', type: 'text', placeholder: 'Оставьте пустым для мастера' }),
        ]),
      ]),
      HL.h('button', {
        class: 'btn', type: 'button',
        onClick: async () => {
          const name = HL.el('#st-name').value.trim();
          const role = HL.el('#st-role').value;
          const password = HL.el('#st-pwd').value;
          if (!name) { HL.err('Введите имя'); return; }
          try {
            await HL.api('/api/admin/staff', { method: 'POST', body: { name, role, password } });
            HL.ok('Сотрудник добавлен');
            renderStaff(root);
          } catch (e) { HL.err(e.message); }
        }
      }, '+ Добавить'),
    ]);
    root.appendChild(addCard);

    const listCard = HL.h('div', { class: 'card', style: { marginTop: '14px' } }, [
      HL.h('h2', {}, 'Сотрудники'),
    ]);
    root.appendChild(listCard);

    let staff;
    try { staff = await HL.api('/api/admin/staff'); }
    catch (e) { listCard.appendChild(HL.h('div', { class: 'muted' }, e.message)); return; }

    const table = HL.h('table', { class: 't' }, [
      HL.h('thead', {}, HL.h('tr', {}, [
        HL.h('th', {}, 'Имя'),
        HL.h('th', {}, 'Роль'),
        HL.h('th', {}, 'Активен'),
        HL.h('th', {}, 'Посещ.'),
        HL.h('th', {}, 'Пароль'),
        HL.h('th', {}, 'Действия'),
      ])),
    ]);
    const tbody = HL.h('tbody');
    for (const s of staff) {
      tbody.appendChild(HL.h('tr', {}, [
        HL.h('td', {}, s.name),
        HL.h('td', {}, s.role === 'admin' ? 'Админ' : 'Мастер'),
        HL.h('td', {}, s.active ? '✓' : '—'),
        HL.h('td', {}, String(s.visits_count)),
        HL.h('td', {}, s.has_password ? 'есть' : 'нет'),
        HL.h('td', { class: 'row' }, [
          HL.h('button', {
            class: 'btn ghost small',
            onClick: async () => {
              const newName = prompt('Новое имя:', s.name);
              if (newName == null || newName.trim() === s.name) return;
              try { await HL.api('/api/admin/staff/' + s.id, { method: 'PATCH', body: { name: newName.trim() } }); HL.ok('Сохранено'); renderStaff(root); }
              catch (e) { HL.err(e.message); }
            }
          }, '✎'),
          HL.h('button', {
            class: 'btn ghost small',
            onClick: async () => {
              const pwd = prompt('Новый пароль (пусто = удалить пароль):', '');
              if (pwd == null) return;
              try {
                await HL.api('/api/admin/staff/' + s.id, {
                  method: 'PATCH',
                  body: pwd ? { password: pwd } : { clear_password: true }
                });
                HL.ok('Пароль обновлён'); renderStaff(root);
              } catch (e) { HL.err(e.message); }
            }
          }, '🔑'),
          HL.h('button', {
            class: 'btn ghost small',
            onClick: async () => {
              try { await HL.api('/api/admin/staff/' + s.id, { method: 'PATCH', body: { active: !s.active } }); renderStaff(root); }
              catch (e) { HL.err(e.message); }
            }
          }, s.active ? '⏸' : '▶'),
          HL.h('button', {
            class: 'btn danger small',
            onClick: async () => {
              if (!confirm('Удалить сотрудника «' + s.name + '»?')) return;
              try { await HL.api('/api/admin/staff/' + s.id, { method: 'DELETE' }); renderStaff(root); }
              catch (e) { HL.err(e.message); }
            }
          }, '🗑'),
        ]),
      ]));
    }
    table.appendChild(tbody);
    listCard.appendChild(table);
  }

  // ==========================================================================
  // ЖУРНАЛ
  // ==========================================================================
  async function renderLogs(root) {
    root.innerHTML = '';
    const card = HL.h('div', { class: 'card' }, [HL.h('h2', {}, 'Журнал действий')]);
    root.appendChild(card);
    let logs;
    try { logs = await HL.api('/api/admin/logs?limit=300'); }
    catch (e) { card.appendChild(HL.h('div', { class: 'muted' }, e.message)); return; }

    if (!logs.length) {
      card.appendChild(HL.h('p', { class: 'muted' }, 'Журнал пока пуст.')); return;
    }

    const table = HL.h('table', { class: 't' }, [
      HL.h('thead', {}, HL.h('tr', {}, [
        HL.h('th', {}, 'Время'),
        HL.h('th', {}, 'Кто'),
        HL.h('th', {}, 'Действие'),
        HL.h('th', {}, 'Объект'),
        HL.h('th', {}, 'Подробно'),
      ])),
    ]);
    const tbody = HL.h('tbody');
    for (const l of logs) {
      const detText = l.details == null ? '' : (typeof l.details === 'string' ? l.details : JSON.stringify(l.details));
      tbody.appendChild(HL.h('tr', {}, [
        HL.h('td', {}, HL.fmtDate(l.created_at)),
        HL.h('td', {}, (l.actor_name || '—') + ' (' + actorRu(l.actor_type) + ')'),
        HL.h('td', {}, l.action),
        HL.h('td', {}, (l.entity || '—') + (l.entity_id ? ' #' + l.entity_id : '')),
        HL.h('td', { style: { maxWidth: '380px', fontSize: '12px', color: 'var(--text-muted)' } }, detText),
      ]));
    }
    table.appendChild(tbody);
    card.appendChild(table);
  }
  function actorRu(t) { return { guest: 'гость', master: 'мастер', admin: 'админ', system: 'система' }[t] || t; }

  // ==========================================================================
  // ДАННЫЕ (Excel + бэкап)
  // ==========================================================================
  function renderData(root) {
    root.innerHTML = '';
    root.appendChild(HL.h('div', { class: 'card' }, [
      HL.h('h2', {}, 'Экспорт в Excel'),
      HL.h('p', { class: 'muted' }, 'Выгрузка всех гостей, посещений, сотрудников и табаков в файл .xlsx.'),
      HL.h('button', {
        class: 'btn', type: 'button',
        onClick: async () => {
          try {
            const res = await fetch('/api/admin/export/excel', { credentials: 'same-origin' });
            if (!res.ok) throw new Error('Ошибка ' + res.status);
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = 'hookah-export.xlsx';
            document.body.appendChild(a); a.click();
            setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
          } catch (e) { HL.err(e.message); }
        }
      }, '⬇ Скачать Excel'),
    ]));

    root.appendChild(HL.h('div', { class: 'card', style: { marginTop: '14px' } }, [
      HL.h('h2', {}, 'Импорт гостей из Excel'),
      HL.h('p', { class: 'muted' }, 'Файл должен содержать лист «Гости» со столбцами: «Телефон», «Ник», «Внутреннее имя» (опционально).'),
      (() => {
        const inp = HL.h('input', { type: 'file', accept: '.xlsx,.xls', class: 'input' });
        inp.addEventListener('change', async () => {
          if (!inp.files[0]) return;
          const fd = new FormData(); fd.append('file', inp.files[0]);
          try {
            const r = await HL.api('/api/admin/import/excel', { method: 'POST', body: fd });
            HL.ok(`Импортировано: ${r.imported}, пропущено: ${r.skipped}`);
          } catch (e) { HL.err(e.message); }
        });
        return inp;
      })(),
    ]));

    root.appendChild(HL.h('div', { class: 'card', style: { marginTop: '14px' } }, [
      HL.h('h2', {}, 'Резервная копия (бэкап) базы'),
      HL.h('p', { class: 'muted' }, 'Скачивает атомарный снимок SQLite-базы. Храните на отдельном носителе.'),
      HL.h('button', {
        class: 'btn alt', type: 'button',
        onClick: async () => {
          try {
            const res = await fetch('/api/admin/backup/download', { credentials: 'same-origin' });
            if (!res.ok) throw new Error('Ошибка ' + res.status);
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url; a.download = 'hookah-backup.db';
            document.body.appendChild(a); a.click();
            setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
          } catch (e) { HL.err(e.message); }
        }
      }, '⬇ Скачать бэкап'),
    ]));
  }

  // ==========================================================================
  // НАСТРОЙКИ
  // ==========================================================================
  async function renderSettings(root) {
    root.innerHTML = '';
    let s;
    try { s = await HL.api('/api/admin/settings'); }
    catch (e) { root.appendChild(HL.h('div', { class: 'card' }, e.message)); return; }

    const inputs = {};
    function field(key, label, big = false) {
      const wrap = HL.h('div', { class: 'field' }, [HL.h('label', {}, label)]);
      const el = big
        ? HL.h('textarea', { class: 'input' })
        : HL.h('input', { class: 'input', type: 'text' });
      el.value = s[key] || '';
      inputs[key] = el;
      wrap.appendChild(el);
      return wrap;
    }

    const themeSel = HL.h('select');
    themeSel.appendChild(HL.h('option', { value: 'dark' }, 'Тёмная'));
    themeSel.appendChild(HL.h('option', { value: 'light' }, 'Светлая'));
    themeSel.value = s.theme || 'dark';
    inputs.theme = themeSel;

    root.appendChild(HL.h('div', { class: 'card' }, [
      HL.h('h2', {}, 'Внешний вид'),
      HL.h('div', { class: 'grid cols-2' }, [
        field('lounge_name', 'Название заведения'),
        HL.h('div', { class: 'field' }, [HL.h('label', {}, 'Тема'), themeSel]),
      ]),
    ]));

    root.appendChild(HL.h('div', { class: 'card', style: { marginTop: '14px' } }, [
      HL.h('h2', {}, 'Надписи на странице гостя'),
      field('guest_welcome_title', 'Заголовок приветствия'),
      field('guest_welcome_subtitle', 'Подзаголовок'),
      field('guest_history_title', 'Заголовок истории'),
      field('guest_empty_history', 'Текст для пустой истории'),
      field('guest_cabinet_label', 'Название «кабинета»'),
    ]));

    root.appendChild(HL.h('div', { class: 'card', style: { marginTop: '14px' } }, [
      HL.h('button', {
        class: 'btn full',
        onClick: async () => {
          const body = {};
          for (const [k, el] of Object.entries(inputs)) body[k] = el.value;
          try {
            await HL.api('/api/admin/settings', { method: 'PUT', body });
            HL.ok('Настройки сохранены');
            HL.applyTheme(body.theme);
            HL.settings = body;
            HL.el('#lounge-name').textContent = body.lounge_name || 'Кальянная';
          } catch (e) { HL.err(e.message); }
        }
      }, 'Сохранить настройки'),
    ]));

    // Смена пароля
    root.appendChild(HL.h('div', { class: 'card', style: { marginTop: '14px' } }, [
      HL.h('h2', {}, 'Смена пароля администратора'),
      (() => {
        const oldP = HL.h('input', { class: 'input', type: 'password', placeholder: 'Старый пароль' });
        const newP = HL.h('input', { class: 'input', type: 'password', placeholder: 'Новый пароль (мин. 4 символа)' });
        const btn = HL.h('button', {
          class: 'btn',
          onClick: async () => {
            try {
              await HL.api('/api/admin/change-password', { method: 'POST', body: { old: oldP.value, new: newP.value } });
              HL.ok('Пароль изменён');
              oldP.value = ''; newP.value = '';
            } catch (e) { HL.err(e.message); }
          }
        }, 'Сменить пароль');
        return HL.h('div', { class: 'grid cols-2' }, [
          HL.h('div', { class: 'field' }, [HL.h('label', {}, 'Старый'), oldP]),
          HL.h('div', { class: 'field' }, [HL.h('label', {}, 'Новый'), newP]),
          HL.h('div', { style: { gridColumn: '1 / -1' } }, btn),
        ]);
      })(),
    ]));
  }
})();
