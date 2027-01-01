# Stage 1: install production dependencies only
FROM node:24-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Stage 2: the image that runs
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
# npm is not needed at runtime, and removing it removes its CVEs too
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# "node" is the non-root user (uid 1000) that the base image ships with.
# The number lets Kubernetes check runAsNonRoot.
USER 1000
EXPOSE 3004
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s CMD wget -qO- http://127.0.0.1:3004/health || exit 1
# Run node directly (not npm start) so it receives SIGTERM
CMD ["node", "src/server.js"]
