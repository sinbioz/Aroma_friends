// Панель кальянного мастера.

(async function () {
  await HL.loadPublicSettings();
  const loungeName = HL.settings.lounge_name || 'Кальянная';
  HL.el('#lounge-name').textContent = loungeName;

  let currentStaff = null;
  let brands = [];

  // Попробуем взять текущую сессию
  try {
    const me = await HL.api('/api/staff/me');
    currentStaff = me.staff;
    enterWorkMode();
  } catch (_) {
    renderLogin();
  }

  HL.el('#logout-btn').addEventListener('click', async () => {
    await HL.api('/api/staff/logout', { method: 'POST' });
    location.reload();
  });

  // ==========================================================================
  // Экран входа сотрудника
  // ==========================================================================
  async function renderLogin() {
    HL.el('#login-view').classList.remove('hidden');
    HL.el('#work-view').classList.add('hidden');
    HL.el('#guest-view').classList.add('hidden');
    HL.el('#logout-btn').classList.add('hidden');
    HL.el('#user-chip').classList.add('hidden');

    const list = HL.el('#masters-list');
    list.innerHTML = '';
    let masters = [];
    try {
      masters = await HL.api('/api/staff/masters');
    } catch (e) { /* nothing */ }

    if (!masters.length) {
      list.appendChild(HL.h('div', { class: 'muted center' },
        'Список мастеров пуст. Попросите администратора добавить вас в /admin'));
      return;
    }

    for (const m of masters) {
      const card = HL.h('button', {
        type: 'button', class: 'btn alt full',
        style: { padding: '14px 16px', justifyContent: 'flex-start' }
      }, [m.name]);
      card.addEventListener('click', () => askPasswordAndLogin(m));
      list.appendChild(card);
    }
  }

  async function askPasswordAndLogin(master) {
    // Попытаемся войти без пароля
    try {
      const r = await HL.api('/api/staff/login-master', { method: 'POST', body: { id: master.id } });
      currentStaff = r.staff;
      enterWorkMode();
    } catch (err) {
      // Скорее всего нужен пароль
      openPwdModal(`Пароль для ${master.name}`, async (pwd) => {
        const r = await HL.api('/api/staff/login-master', { method: 'POST', body: { id: master.id, password: pwd } });
        currentStaff = r.staff;
        enterWorkMode();
      });
    }
  }

  function openPwdModal(title, onSubmit) {
    const back = HL.el('#pwd-modal');
    HL.el('#pwd-title').textContent = title;
    const input = HL.el('#pwd-input');
    input.value = '';
    back.classList.add('show');
    setTimeout(() => input.focus(), 50);

    const close = () => back.classList.remove('show');
    HL.el('#pwd-cancel').onclick = close;
    HL.el('#pwd-ok').onclick = async () => {
      try { await onSubmit(input.value); close(); }
      catch (e) { HL.err(e.message); }
    };
    input.onkeydown = (e) => { if (e.key === 'Enter') HL.el('#pwd-ok').click(); };
  }

  // ==========================================================================
  // Рабочий режим
  // ==========================================================================
  async function enterWorkMode() {
    HL.el('#login-view').classList.add('hidden');
    HL.el('#work-view').classList.remove('hidden');
    HL.el('#logout-btn').classList.remove('hidden');
    const chip = HL.el('#user-chip');
    chip.textContent = currentStaff.name + (currentStaff.role === 'admin' ? ' (админ)' : '');
    chip.classList.remove('hidden');
    HL.el('#my-shift-chip').textContent = 'Смена: ' + currentStaff.name;

    try { brands = await HL.api('/api/tobacco/brands'); } catch { brands = []; }

    setupSearch();
    await loadGuests();
  }

  function setupSearch() {
    const input = HL.el('#guest-search');
    let timer;
    input.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(() => loadGuests(input.value.trim()), 250);
    };
  }

  async function loadGuests(q = '') {
    const list = HL.el('#guests-list');
    list.innerHTML = '';
    let guests;
    try { guests = await HL.api('/api/staff/guests?q=' + encodeURIComponent(q)); }
    catch (e) { HL.err(e.message); return; }

    if (!guests.length) {
      list.appendChild(HL.h('div', { class: 'muted center', style: { gridColumn: '1 / -1' } },
        'Гостей не найдено.'));
      return;
    }

    for (const g of guests) {
      const card = HL.h('div', { class: 'card', style: { cursor: 'pointer' } }, [
        HL.h('div', { class: 'row between' }, [
          HL.h('div', {}, [
            HL.h('div', { class: 'gradient-text', style: { fontWeight: 700, fontSize: '17px' } }, g.nickname),
            HL.h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '2px' } }, g.phone),
            g.internal_name ? HL.h('div', { class: 'dim', style: { fontSize: '12px', marginTop: '4px' } }, '👤 ' + g.internal_name) : null,
          ]),
          HL.h('div', { class: 'center' }, [
            HL.h('div', { class: 'badge accent' }, g.visits_count + ' визитов'),
            g.last_visit ? HL.h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '4px' } }, HL.fmtDateOnly(g.last_visit)) : null,
          ]),
        ]),
      ]);
      card.addEventListener('click', () => openGuest(g.id));
      list.appendChild(card);
    }
  }

  // ==========================================================================
  // Карточка гостя для сотрудника
  // ==========================================================================
  async function openGuest(id) {
    let data;
    try { data = await HL.api('/api/staff/guests/' + id); }
    catch (e) { HL.err(e.message); return; }

    HL.el('#work-view').classList.add('hidden');
    const view = HL.el('#guest-view');
    view.classList.remove('hidden');
    view.innerHTML = '';

    const g = data.guest;

    const head = HL.h('div', { class: 'card' }, [
      HL.h('div', { class: 'row between wrap' }, [
        HL.h('div', {}, [
          HL.h('h1', { class: 'gradient-text', style: { margin: 0 } }, g.nickname),
          HL.h('div', { class: 'muted', style: { fontSize: '13px' } }, g.phone),
        ]),
        HL.h('button', {
          class: 'btn ghost small',
          onClick: () => {
            view.classList.add('hidden');
            HL.el('#work-view').classList.remove('hidden');
            loadGuests(HL.el('#guest-search').value.trim());
          }
        }, '← К списку'),
      ]),
      HL.h('div', { class: 'divider' }),
      HL.h('div', { class: 'field', style: { marginBottom: 0 } }, [
        HL.h('label', {}, 'Внутреннее имя (видят только сотрудники)'),
        (() => {
          const inp = HL.h('input', { class: 'input', type: 'text', placeholder: 'Например: «Костя, друг Артёма»' });
          inp.value = g.internal_name || '';
          let t;
          inp.addEventListener('input', () => {
            clearTimeout(t);
            t = setTimeout(async () => {
              try {
                await HL.api(`/api/staff/guests/${id}/internal-name`, { method: 'PATCH', body: { internal_name: inp.value } });
              } catch (e) { HL.err(e.message); }
            }, 600);
          });
          return inp;
        })(),
      ]),
      HL.h('div', { class: 'row', style: { marginTop: '12px' } }, [
        HL.h('button', {
          class: 'btn alt',
          onClick: async () => {
            try {
              await HL.api(`/api/staff/guests/${id}/visits`, { method: 'POST' });
              HL.ok('Посещение добавлено');
              openGuest(id);
            } catch (e) { HL.err(e.message); }
          }
        }, '+ Добавить посещение'),
      ]),
    ]);
    view.appendChild(head);

    if (!data.visits.length) {
      view.appendChild(HL.h('div', { class: 'card', style: { marginTop: '14px' } }, [
        HL.h('p', { class: 'muted center', style: { margin: 0 } }, 'Посещений ещё нет.'),
      ]));
      return;
    }

    for (const v of data.visits) {
      view.appendChild(renderVisitForStaff(v, id));
    }
  }

  function renderVisitForStaff(v, guestId) {
    const wrap = HL.h('div', { class: 'card visit' });

    const head = HL.h('div', { class: 'visit-head' }, [
      HL.h('div', {}, [
        HL.h('div', { class: 'visit-date' }, HL.fmtDate(v.visit_date)),
        HL.h('div', { class: 'visit-master' }, 'Мастер: ' + (v.staff_name || '—')),
      ]),
      HL.h('div', { class: 'row' }, [
        v.is_favorite ? HL.h('span', { class: 'heart-btn on' }, '♥ В избранном у гостя') : null,
        v.rating ? HL.h('span', { class: 'badge warn' }, '★ ' + v.rating + ' / 5') : HL.h('span', { class: 'badge' }, 'Без оценки'),
      ]),
    ]);
    wrap.appendChild(head);

    // Текущий микс
    if (v.mix && v.mix.length) {
      const list = HL.h('div', { class: 'mix-list' });
      for (const p of v.mix) {
        list.appendChild(HL.h('div', { class: 'mix-row' }, [
          HL.h('span', { class: 'mix-percent' }, p.percent + '%'),
          HL.h('div', {}, [
            HL.h('div', {}, p.name),
            HL.h('div', { class: 'mix-brand' }, p.brand),
          ]),
        ]));
      }
      wrap.appendChild(list);
    }

    // Комментарий гостя
    if (v.comment) {
      wrap.appendChild(HL.h('div', {
        class: 'badge', style: { display: 'block', padding: '10px 12px', whiteSpace: 'pre-wrap', marginTop: '4px' }
      }, '«' + v.comment + '»'));
    }

    // Конструктор микса
    wrap.appendChild(buildMixEditor(v, guestId));

    return wrap;
  }

  // --------------------------------------------------------------------------
  // Конструктор микса
  // --------------------------------------------------------------------------
  function buildMixEditor(visit, guestId) {
    const wrap = HL.h('div', { style: { marginTop: '12px' } });
    wrap.appendChild(HL.h('div', { class: 'dim', style: { fontSize: '13px', marginBottom: '8px' } },
      visit.mix && visit.mix.length ? '✎ Изменить состав микса' : 'Записать состав микса'));

    const state = {
      items: (visit.mix && visit.mix.length)
        ? visit.mix.map(p => ({ tobacco_id: p.tobacco_id, brand: p.brand, name: p.name, percent: p.percent }))
        : [],
    };

    const rowsBox = HL.h('div', { class: 'mix-list' });
    const renderRows = () => {
      rowsBox.innerHTML = '';
      let sum = 0;
      state.items.forEach((it, idx) => {
        sum += Number(it.percent) || 0;
        const percentInp = HL.h('input', {
          class: 'input', type: 'number', min: 1, max: 100,
          style: { width: '80px', textAlign: 'center', padding: '8px' }
        });
        percentInp.value = it.percent;
        percentInp.addEventListener('input', () => {
          it.percent = Math.max(0, Math.min(100, parseInt(percentInp.value || '0', 10)));
          updateTotal();
        });

        rowsBox.appendChild(HL.h('div', { class: 'mix-row' }, [
          percentInp,
          HL.h('div', { style: { flex: 1 } }, [
            HL.h('div', {}, it.name),
            HL.h('div', { class: 'mix-brand' }, it.brand),
          ]),
          HL.h('button', {
            class: 'btn ghost small', type: 'button',
            onClick: () => { state.items.splice(idx, 1); renderRows(); }
          }, '×'),
        ]));
      });
      totalEl.textContent = 'Сумма: ' + sum + '%';
      totalEl.className = 'badge ' + (sum === 100 ? 'success' : 'warn');
    };

    const totalEl = HL.h('span', { class: 'badge warn' }, 'Сумма: 0%');
    function updateTotal() {
      let sum = 0;
      for (const it of state.items) sum += Number(it.percent) || 0;
      totalEl.textContent = 'Сумма: ' + sum + '%';
      totalEl.className = 'badge ' + (sum === 100 ? 'success' : 'warn');
    }

    wrap.appendChild(rowsBox);

    // Поле поиска табака
    const brandSel = HL.h('select', { style: { maxWidth: '160px' } });
    brandSel.appendChild(HL.h('option', { value: '' }, 'Все бренды'));
    for (const b of brands) brandSel.appendChild(HL.h('option', { value: b }, b));

    const searchBox = HL.h('div', { style: { position: 'relative', flex: 1 } });
    const searchInp = HL.h('input', {
      class: 'input', type: 'text', placeholder: 'Поиск табака (введите название по-русски)…'
    });
    searchBox.appendChild(searchInp);

    const suggestBox = HL.h('div', { class: 'suggest', style: { display: 'none' } });
    searchBox.appendChild(suggestBox);

    let activeIdx = -1;
    let currentResults = [];
    const doSearch = HL.debounce ? HL.debounce(runSearch, 200) : debounce(runSearch, 200);
    async function runSearch() {
      const q = searchInp.value.trim();
      const brand = brandSel.value;
      try {
        const url = '/api/tobacco/search?q=' + encodeURIComponent(q) + (brand ? '&brand=' + encodeURIComponent(brand) : '');
        currentResults = await HL.api(url);
        renderSuggest();
      } catch (e) { HL.err(e.message); }
    }
    function renderSuggest() {
      suggestBox.innerHTML = '';
      if (!currentResults.length) { suggestBox.style.display = 'none'; return; }
      activeIdx = -1;
      currentResults.forEach((t, i) => {
        const item = HL.h('div', { class: 'suggest-item' }, [
          HL.h('div', {}, t.name),
          HL.h('div', { class: 'brand' }, t.brand),
        ]);
        item.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          addItem(t);
          suggestBox.style.display = 'none';
          searchInp.value = '';
        });
        suggestBox.appendChild(item);
      });
      suggestBox.style.display = 'block';
    }

    searchInp.addEventListener('focus', runSearch);
    searchInp.addEventListener('input', doSearch);
    searchInp.addEventListener('blur', () => setTimeout(() => { suggestBox.style.display = 'none'; }, 150));
    searchInp.addEventListener('keydown', (e) => {
      const items = suggestBox.querySelectorAll('.suggest-item');
      if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx = Math.min(activeIdx + 1, items.length - 1); highlight(items); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx = Math.max(activeIdx - 1, 0); highlight(items); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (activeIdx >= 0 && currentResults[activeIdx]) {
          addItem(currentResults[activeIdx]);
          suggestBox.style.display = 'none'; searchInp.value = '';
        }
      }
    });
    function highlight(items) {
      items.forEach((el, i) => el.classList.toggle('active', i === activeIdx));
    }
    brandSel.addEventListener('change', runSearch);

    function addItem(t) {
      // Если уже есть — не дублируем
      if (state.items.some(x => x.tobacco_id === t.id)) {
        HL.err('Этот табак уже добавлен'); return;
      }
      // Подбираем процент по умолчанию: равные доли
      const newCount = state.items.length + 1;
      const equal = Math.floor(100 / newCount);
      for (const it of state.items) it.percent = equal;
      const last = 100 - equal * (newCount - 1);
      state.items.push({ tobacco_id: t.id, brand: t.brand, name: t.name, percent: last });
      renderRows();
    }

    wrap.appendChild(HL.h('div', { class: 'row', style: { marginTop: '8px' } }, [
      brandSel,
      searchBox,
    ]));

    // Нижняя панель действий
    const actions = HL.h('div', { class: 'row between', style: { marginTop: '12px', flexWrap: 'wrap', gap: '8px' } }, [
      totalEl,
      HL.h('div', { class: 'row' }, [
        HL.h('button', {
          class: 'btn ghost small', type: 'button',
          onClick: () => {
            // Равные доли
            if (!state.items.length) return;
            const n = state.items.length;
            const eq = Math.floor(100 / n);
            state.items.forEach((it, i) => it.percent = i === n - 1 ? 100 - eq * (n - 1) : eq);
            renderRows();
          }
        }, 'Поровну'),
        HL.h('button', {
          class: 'btn', type: 'button',
          onClick: async () => {
            if (!state.items.length) { HL.err('Добавьте хотя бы один табак'); return; }
            const sum = state.items.reduce((a, b) => a + Number(b.percent || 0), 0);
            if (sum !== 100) { HL.err('Сумма должна быть 100%. Сейчас: ' + sum); return; }
            try {
              await HL.api(`/api/staff/visits/${visit.id}/mix`, {
                method: 'PATCH',
                body: { mix: state.items.map(i => ({ tobacco_id: i.tobacco_id, percent: i.percent })) },
              });
              HL.ok('Микс сохранён');
              openGuest(guestId);
            } catch (e) { HL.err(e.message); }
          }
        }, 'Сохранить микс'),
      ]),
    ]);
    wrap.appendChild(actions);

    renderRows();
    return wrap;
  }

  // мини debounce, на случай если глобальной нет
  function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  }
})();
