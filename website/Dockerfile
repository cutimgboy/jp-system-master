ARG NODE_IMAGE=node:22-alpine
FROM ${NODE_IMAGE} AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG PUBLIC_ORIGIN
ENV NEXT_TELEMETRY_DISABLED=1 \
    BACKEND_API_BASE=http://backend:3000 \
    NEXT_PUBLIC_BASE_PATH=/website \
    NEXT_PUBLIC_SITE_URL=${PUBLIC_ORIGIN}/website \
    NEXT_PUBLIC_TRADE_ORIGIN=${PUBLIC_ORIGIN}
RUN npm run build

FROM ${NODE_IMAGE}
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    BACKEND_API_BASE=http://backend:3000 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/docs/legal ./docs/legal
USER node
EXPOSE 3000
CMD ["node", "server.js"]
