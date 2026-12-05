# Stage 1: Build React + Tailwind SPA bundle
FROM node:22-slim AS frontend-builder
WORKDIR /app

COPY package.json ./
RUN npm install --no-audit --no-fund

COPY index.html tsconfig.json vite.config.ts firebase-applet-config.json ./
COPY src ./src
RUN npm run build

# Stage 2: Stateless Express + WebSocket runtime for Google Cloud Run
FROM node:22-slim
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY tsconfig.json server.ts ./
COPY src/shared ./src/shared
COPY src/data ./src/data
COPY --from=frontend-builder /app/dist ./dist

EXPOSE 8080

CMD ["./node_modules/.bin/tsx", "server.ts"]
