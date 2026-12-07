# Allergy Africa API: production image.
#   docker build -t allergy-africa-api --build-arg RELEASE=$(git rev-parse --short HEAD) .
#   docker run --env-file server.env -p 4000:4000 allergy-africa-api
# Configuration comes only from environment variables at run time: no secrets in the image.
# The web client is not part of this image; it is a static build deployed to a static host.

FROM node:22-bookworm-slim AS deps
WORKDIR /app
# Workspace manifests only, so this layer is cached until dependencies change.
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev --workspace server --include-workspace-root=false --no-audit --no-fund \
 && npm cache clean --force

FROM node:22-bookworm-slim
ARG RELEASE=""
ENV NODE_ENV=production \
    PORT=4000 \
    RELEASE=${RELEASE}
WORKDIR /app
# Manifests and installed packages (hoisted to /app/node_modules; any nested ones come along too).
COPY --from=deps /app ./
COPY server/src server/src
COPY server/scripts server/scripts
COPY server/seed server/seed
# Unprivileged user. Local uploads (if used) go to a mounted volume at UPLOAD_DIR.
RUN mkdir -p /data/uploads && chown node:node /data/uploads
USER node
WORKDIR /app/server
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# node directly (not npm) so SIGTERM reaches the server and it shuts down gracefully.
CMD ["node", "src/server.js"]
