# syntax=docker/dockerfile:1
# Build from the repo root:  docker build -f apps/api/Dockerfile .
#
# Ubuntu 24.04 because its packages are the tool versions Recast was tested against.
FROM node:22-bookworm-slim AS node

FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=production \
    DATA_DIR=/data \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/corepack/dist/corepack.js /usr/local/bin/corepack \
 && corepack enable && corepack prepare pnpm@10.28.0 --activate

# Conversion tools. Fonts matter: LibreOffice substitutes badly without them.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates openssl util-linux \
      ffmpeg \
      imagemagick libheif-plugin-libde265 libheif-plugin-aomdec libheif-plugin-x265 libheif-plugin-aomenc \
      librsvg2-bin poppler-utils libarchive-tools pandoc \
      libreoffice-writer libreoffice-calc libreoffice-impress libreoffice-draw \
      fonttools python3-brotli \
      calibre \
      fonts-liberation fonts-dejavu-core fonts-noto-core fonts-noto-cjk \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /repo
COPY . .
# Dev dependencies stay: the pre-deploy step runs `prisma migrate deploy` from this image.
RUN NODE_ENV=development pnpm install --frozen-lockfile --filter @recast/api... \
 && pnpm --filter @recast/db generate \
 && pnpm --filter @recast/api build

# Conversions run as an unprivileged user. The entrypoint starts as root only
# to take ownership of the mounted volume, then drops to it.
RUN useradd --system --uid 10001 --home-dir /nonexistent --shell /usr/sbin/nologin recast \
 && mkdir -p /data && chown recast:recast /data
COPY apps/api/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 755 /usr/local/bin/docker-entrypoint.sh

VOLUME /data
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT ?? process.env.API_PORT ?? 4000}/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "apps/api/dist/server.js"]
