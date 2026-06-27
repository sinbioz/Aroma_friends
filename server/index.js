'use strict';

require('dotenv').config();

const express = require('express');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const path = require('path');

// Инициализируем БД до подключения роутов
require('./db');

const publicRoutes = require('./routes/public');
const guestRoutes = require('./routes/guest');
const staffRoutes = require('./routes/staff');
const tobaccoRoutes = require('./routes/tobacco');
const adminRoutes = require('./routes/admin');

const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Лимиты на эндпоинты входа (защита от подбора)
const loginLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Слишком много попыток. Подождите немного.' },
});

app.use('/api/guest/login', loginLimiter);
app.use('/api/staff/login-master', loginLimiter);
app.use('/api/staff/login-admin', loginLimiter);

// API роуты
app.use('/api/public', publicRoutes);
app.use('/api/guest', guestRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/tobacco', tobaccoRoutes);
app.use('/api/admin', adminRoutes);

// Статика фронтенда
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir, { extensions: ['html'] }));

// SPA-фолбэк (любой нераспознанный путь — отдаём index.html)
app.get(/^\/(?!api\/).*/, (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

// Глобальный обработчик ошибок
app.use((err, req, res, next) => {
  console.error('[error]', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
  console.log(`[server] Hookah Lounge запущен на http://0.0.0.0:${PORT}`);
});
