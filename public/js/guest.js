// Гостевой UI: вход, личный кабинет с историей посещений.

(async function () {
  await HL.loadPublicSettings();
  applyLabels(HL.settings);

  // Попробуем сразу загрузить профиль — вдруг уже залогинен.
  try {
    const data = await HL.api('/api/guest/me');
    showProfile(data);
  } catch (e) { /* не залогинен — показываем форму входа */ }

  HL.el('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = HL.el('#submit-btn');
    btn.disabled = true; btn.textContent = 'Входим…';
    const phone = HL.el('#phone').value.trim();
    const nickname = HL.el('#nick').value.trim();
    try {
      await HL.api('/api/guest/login', { method: 'POST', body: { phone, nickname } });
      const data = await HL.api('/api/guest/me');
      showProfile(data);
    } catch (err) {
      HL.err(err.message);
    } finally {
      btn.disabled = false; btn.textContent = 'Войти';
    }
  });

  function applyLabels(s) {
    if (s.lounge_name) HL.el('#lounge-name').textContent = s.lounge_name;
    if (s.guest_welcome_title) HL.el('#welcome-title').textContent = s.guest_welcome_title;
    if (s.guest_welcome_subtitle) HL.el('#welcome-subtitle').textContent = s.guest_welcome_subtitle;
  }

  function showProfile(data) {
    HL.el('#welcome-card').classList.add('hidden');
    const root = HL.el('#profile');
    root.classList.remove('hidden');
    root.innerHTML = '';

    // Заголовок профиля
    const header = HL.h('div', { class: 'card' }, [
      HL.h('div', { class: 'row between' }, [
        HL.h('div', {}, [
          HL.h('h1', { class: 'gradient-text', style: { margin: 0 } }, data.guest.nickname),
          HL.h('div', { class: 'muted', style: { marginTop: '4px', fontSize: '13px' } }, data.guest.phone),
        ]),
        HL.h('button', {
          class: 'btn ghost small',
          onClick: async () => {
            await HL.api('/api/guest/logout', { method: 'POST' });
            location.reload();
          }
        }, 'Выйти'),
      ]),
      HL.h('div', { class: 'divider' }),
      HL.h('h2', { style: { margin: 0 } }, HL.settings.guest_history_title || 'История ваших кальянов'),
    ]);
    root.appendChild(header);

    if (!data.visits.length) {
      root.appendChild(HL.h('div', { class: 'card', style: { marginTop: '14px' } }, [
        HL.h('p', { class: 'muted center', style: { margin: 0 } },
          HL.settings.guest_empty_history || 'У вас пока нет посещений.'),
      ]));
      return;
    }

    for (const v of data.visits) {
      root.appendChild(renderVisitCard(v));
    }
  }

  function renderVisitCard(v) {
    const wrap = HL.h('div', { class: 'card visit', 'data-id': v.id });

    // Шапка карточки
    const head = HL.h('div', { class: 'visit-head' }, [
      HL.h('div', {}, [
        HL.h('div', { class: 'visit-date' }, HL.fmtDateOnly(v.visit_date)),
        v.staff_name
          ? HL.h('div', { class: 'visit-master' }, 'Мастер: ' + v.staff_name)
          : HL.h('div', { class: 'visit-master' }, 'Мастер ещё не указан'),
      ]),
      renderHeart(v),
    ]);
    wrap.appendChild(head);

    // Микс
    if (v.mix && v.mix.length) {
      const mixWrap = HL.h('div', { class: 'mix-list' });
      for (const p of v.mix) {
        mixWrap.appendChild(HL.h('div', { class: 'mix-row' }, [
          HL.h('span', { class: 'mix-percent' }, p.percent + '%'),
          HL.h('div', {}, [
            HL.h('div', {}, p.name),
            HL.h('div', { class: 'mix-brand' }, p.brand),
          ]),
        ]));
      }
      wrap.appendChild(mixWrap);
    } else {
      wrap.appendChild(HL.h('div', { class: 'muted', style: { fontSize: '13px', margin: '6px 0 12px' } },
        'Мастер ещё не записал состав микса.'));
    }

    // Оценка
    wrap.appendChild(HL.h('div', { class: 'row', style: { marginTop: '8px' } }, [
      HL.h('span', { class: 'dim', style: { fontSize: '13px' } }, 'Ваша оценка:'),
      HL.renderStars(v.rating, async (val) => {
        try {
          await HL.api(`/api/guest/visits/${v.id}/rate`, { method: 'POST', body: { rating: val } });
          v.rating = val;
          updateStars(wrap, val);
          HL.ok('Оценка сохранена');
        } catch (e) { HL.err(e.message); }
      }),
    ]));

    // Комментарий
    const ta = HL.h('textarea', {
      class: 'input', placeholder: 'Ваш комментарий к этому кальяну…',
      maxlength: 1000, style: { marginTop: '10px' },
    });
    ta.value = v.comment || '';
    let savedTimer;
    ta.addEventListener('input', () => {
      clearTimeout(savedTimer);
      savedTimer = setTimeout(async () => {
        try {
          await HL.api(`/api/guest/visits/${v.id}/comment`, { method: 'POST', body: { comment: ta.value } });
        } catch (e) { HL.err(e.message); }
      }, 700);
    });
    wrap.appendChild(ta);

    return wrap;
  }

  function renderHeart(v) {
    const btn = HL.h('button', {
      type: 'button',
      class: 'heart-btn' + (v.is_favorite ? ' on' : ''),
      title: 'Отметить как любимый кальян',
    }, [v.is_favorite ? '♥ Любимый' : '♡ В избранное']);
    btn.addEventListener('click', async () => {
      const next = !v.is_favorite;
      try {
        await HL.api(`/api/guest/visits/${v.id}/favorite`, { method: 'POST', body: { is_favorite: next } });
        v.is_favorite = next;
        btn.classList.toggle('on', next);
        btn.textContent = next ? '♥ Любимый' : '♡ В избранное';
      } catch (e) { HL.err(e.message); }
    });
    return btn;
  }

  function updateStars(wrap, val) {
    const buttons = wrap.querySelectorAll('.stars button');
    buttons.forEach((b, i) => b.classList.toggle('active', i < val));
  }
})();
