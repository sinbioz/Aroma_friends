// Hookah Lounge — общие утилиты фронтенда.
// Без сборки/бандлера: чистый ES2017+. Импортируется как обычный <script>.

(function () {
  const App = {};
  window.HL = App;

  // --------------------------------------------------------------------------
  // Fetch API helper
  // --------------------------------------------------------------------------
  App.api = async function (path, opts = {}) {
    const init = {
      method: opts.method || 'GET',
      credentials: 'same-origin',
      headers: { 'Accept': 'application/json' },
    };
    if (opts.body !== undefined && !(opts.body instanceof FormData)) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    } else if (opts.body instanceof FormData) {
      init.body = opts.body;
    }
    const res = await fetch(path, init);
    const ctype = res.headers.get('content-type') || '';
    if (!ctype.includes('application/json')) {
      if (!res.ok) throw new Error('Ошибка ' + res.status);
      return res; // например, для скачивания файлов
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || ('Ошибка ' + res.status));
    return data;
  };

  // --------------------------------------------------------------------------
  // Тосты
  // --------------------------------------------------------------------------
  function ensureToastWrap() {
    let wrap = document.querySelector('.toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'toast-wrap';
      document.body.appendChild(wrap);
    }
    return wrap;
  }

  App.toast = function (msg, kind = '') {
    const wrap = ensureToastWrap();
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .4s'; el.style.opacity = '0';
      setTimeout(() => el.remove(), 400);
    }, 2800);
  };
  App.ok = (m) => App.toast(m, 'ok');
  App.err = (m) => App.toast(m, 'err');

  // --------------------------------------------------------------------------
  // Удобный DOM-хелпер
  // --------------------------------------------------------------------------
  App.el = function (sel, root = document) { return root.querySelector(sel); };
  App.els = function (sel, root = document) { return Array.from(root.querySelectorAll(sel)); };

  App.h = function (tag, attrs = {}, children = []) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') e.innerHTML = v;
      else if (v !== null && v !== undefined) e.setAttribute(k, v);
    }
    const arr = Array.isArray(children) ? children : [children];
    for (const c of arr) {
      if (c == null || c === false) continue;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return e;
  };

  // --------------------------------------------------------------------------
  // Форматирование
  // --------------------------------------------------------------------------
  App.fmtDate = function (s) {
    if (!s) return '';
    // SQLite даёт 'YYYY-MM-DD HH:MM:SS' (UTC). Преобразуем в локальное время.
    const d = s.includes('T') ? new Date(s) : new Date(s.replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return s;
    const p = n => String(n).padStart(2, '0');
    return `${p(d.getDate())}.${p(d.getMonth()+1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  App.fmtDateOnly = function (s) {
    if (!s) return '';
    const d = s.includes('T') ? new Date(s) : new Date(s.replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return s;
    const p = n => String(n).padStart(2, '0');
    return `${p(d.getDate())}.${p(d.getMonth()+1)}.${d.getFullYear()}`;
  };

  // --------------------------------------------------------------------------
  // Тема (dark/light) — управляется настройками сервера
  // --------------------------------------------------------------------------
  App.applyTheme = function (theme) {
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
  };

  App.loadPublicSettings = async function () {
    try {
      const s = await App.api('/api/public/settings');
      App.settings = s;
      App.applyTheme(s.theme || 'dark');
      return s;
    } catch (e) {
      App.settings = {};
      App.applyTheme('dark');
      return {};
    }
  };

  // --------------------------------------------------------------------------
  // Звёзды-оценка (используется в нескольких местах)
  // --------------------------------------------------------------------------
  App.renderStars = function (current, onPick, opts = {}) {
    const wrap = App.h('span', { class: 'stars', 'data-readonly': opts.readonly ? 'true' : 'false' });
    for (let i = 1; i <= 5; i++) {
      const b = App.h('button', { type: 'button', class: i <= (current || 0) ? 'active' : '' }, '★');
      if (!opts.readonly) b.addEventListener('click', () => onPick && onPick(i));
      wrap.appendChild(b);
    }
    return wrap;
  };
})();
