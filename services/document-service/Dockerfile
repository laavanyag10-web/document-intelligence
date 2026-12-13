FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY database/package.json database/
COPY services/gateway/package.json services/gateway/
COPY services/auth-service/package.json services/auth-service/
COPY services/document-service/package.json services/document-service/
COPY services/insights-service/package.json services/insights-service/
COPY client/package.json client/

RUN npm ci

COPY database ./database
COPY services/document-service ./services/document-service

RUN npm run build --workspace=database && npm run build --workspace=services/document-service
RUN npm prune --omit=dev

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV DOCUMENT_SERVICE_PORT=5002

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/database/package.json ./database/
COPY --from=builder /app/database/dist ./database/dist
COPY --from=builder /app/database/migrations ./database/migrations
COPY --from=builder /app/database/migrations_pg ./database/migrations_pg
COPY --from=builder /app/services/document-service/package.json ./services/document-service/
COPY --from=builder /app/services/document-service/dist ./services/document-service/dist

RUN mkdir -p /app/database /app/storage/uploads && chown -R node:node /app
USER node

EXPOSE 5002
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5002/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "services/document-service/dist/index.js"]
