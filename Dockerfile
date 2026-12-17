# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Build shared, web (Vite), and server (TypeScript)
# Supports linux/arm64 (Raspberry Pi NAS) and linux/amd64
# ==============================================================================
FROM node:22-alpine AS builder

WORKDIR /app

# Copy workspace manifests first for optimal layer caching
COPY package.json package-lock.json* ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY web/package.json ./web/

RUN npm ci || npm install

# Copy source code
COPY shared ./shared
COPY server ./server
COPY web ./web

# Build all workspaces in order: shared -> web -> server
RUN npm run build

# ==============================================================================
# Stage 2: Minimal production runtime (~70-90 MB RAM footprint)
# ==============================================================================
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3080
ENV HOST=0.0.0.0
ENV DATA_DIR=/app/data

# Copy manifests and install production dependencies only
COPY package.json package-lock.json* ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY web/package.json ./web/

RUN npm ci --omit=dev --workspace=shared --workspace=server || npm install --omit=dev --workspace=shared --workspace=server

# Copy compiled artifacts
COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/web/dist ./web/dist

# Ensure persistent data directory exists and is owned by non-root user
RUN mkdir -p /app/data && chown node:node /app/data

USER node

EXPOSE 3080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3080/api/v1/health || exit 1

CMD ["node", "server/dist/index.js"]
