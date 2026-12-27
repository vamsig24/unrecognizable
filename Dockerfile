# Build the site. This stage runs natively, so building for another processor type is fast.
FROM --platform=$BUILDPLATFORM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY server ./server
COPY src ./src
RUN npx vite build

# Serve it, and read and write the data file. The server needs no packages, only Node.
# Your goals are never in the image: they're in the data folder on your computer.
FROM node:24-alpine
WORKDIR /app
COPY server ./server
COPY --from=build /app/dist ./dist
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 DATA_DIR=/data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q --spider http://127.0.0.1:8080/ || exit 1
# It starts as root only to become the owner of the data folder: see server/index.ts.
CMD ["node", "server/index.ts"]
