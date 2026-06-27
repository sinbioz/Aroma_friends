FROM node:20-bookworm-slim

WORKDIR /app

# Установка зависимостей для сборки better-sqlite3
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY . .

# Создаём каталог для базы данных
RUN mkdir -p /app/data /app/backups

ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/app/data/hookah.db

EXPOSE 3000

# Сидинг при первом запуске и старт сервера
CMD ["sh", "-c", "node server/seed.js && node server/index.js"]
