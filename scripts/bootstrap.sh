#!/usr/bin/env bash
# Recast bootstrap: creates the monorepo tree, pinned dependencies, config, env,
# Prisma schema, and Railway/Docker config. Idempotent: existing files are kept.
#
# Usage: run from inside an empty repo directory (after `git init`).
#   bash bootstrap.sh
set -euo pipefail

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing: $1. $2" >&2; exit 1; }; }
need node "Install Node 22 (nvm install 22)."
need pnpm "Run: corepack enable && corepack prepare pnpm@10.28.0 --activate"

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 22 ] || { echo "Node 22+ required, found $(node -v)" >&2; exit 1; }

# write <path>: writes stdin to path unless the file already exists.
write() {
  local path="$1"
  mkdir -p "$(dirname "$path")"
  if [ -e "$path" ]; then cat >/dev/null; echo "keep   $path"; else cat >"$path"; echo "create $path"; fi
}

echo "==> Folders"
mkdir -p apps/web/app apps/web/components apps/web/lib apps/web/public \
  apps/api/src/engines apps/api/src/lib apps/api/src/routes apps/api/test \
  packages/db/prisma/migrations packages/db/src \
  packages/formats/src packages/formats/test \
  packages/config scripts data

echo "==> Root config"
write package.json <<'EOF'
{
  "name": "recast",
  "private": true,
  "packageManager": "pnpm@10.28.0",
  "engines": { "node": ">=22" },
  "scripts": {
    "build": "turbo run build",
    "dev": "turbo run dev",
    "lint": "turbo run lint",
    "typecheck": "turbo run typecheck",
    "test": "turbo run test",
    "db:generate": "pnpm --filter @recast/db generate",
    "db:migrate": "pnpm --filter @recast/db migrate",
    "db:deploy": "pnpm --filter @recast/db deploy:migrations",
    "format": "prettier --write ."
  }
}
EOF

write pnpm-workspace.yaml <<'EOF'
packages:
  - "apps/*"
  - "packages/*"
onlyBuiltDependencies:
  - "@prisma/engines"
  - esbuild
  - prisma
  - sharp
EOF

write turbo.json <<'EOF'
{
  "$schema": "https://turbo.build/schema.json",
  "globalDependencies": [".env"],
  "tasks": {
    "generate": { "cache": false },
    "build": {
      "dependsOn": ["^build", "@recast/db#generate"],
      "outputs": ["dist/**", ".next/**", "!.next/cache/**"]
    },
    "dev": { "dependsOn": ["@recast/db#generate"], "cache": false, "persistent": true },
    "lint": {},
    "typecheck": { "dependsOn": ["@recast/db#generate"] },
    "test": { "dependsOn": ["@recast/db#generate"] }
  }
}
EOF

write tsconfig.base.json <<'EOF'
{
  "extends": "./packages/config/tsconfig.base.json"
}
EOF

write .nvmrc <<'EOF'
22
EOF

write .prettierrc <<'EOF'
{ "semi": true, "singleQuote": true, "trailingComma": "all", "printWidth": 100 }
EOF

write .prettierignore <<'EOF'
node_modules
.next
dist
pnpm-lock.yaml
packages/db/src/generated
data
EOF

write .gitignore <<'EOF'
node_modules
.next
dist
.turbo
*.tsbuildinfo
.env
.env.*
!.env.example
data/*
!data/.gitkeep
packages/db/src/generated
.DS_Store
EOF

write .dockerignore <<'EOF'
**/node_modules
**/.next
**/dist
.turbo
.git
.env
data
EOF

write data/.gitkeep <<'EOF'
EOF

echo "==> Env"
write .env.example <<'EOF'
# Postgres connection string. Local default matches docker-compose.yml.
# On Railway: set to ${{Postgres.DATABASE_URL}} on the api service.
DATABASE_URL="postgresql://recast:recast@localhost:5470/recast?schema=public"

# API listen address.
API_HOST="0.0.0.0"
API_PORT="4000"

# Exact origin(s) of the web app allowed to call the API (comma separated, no trailing slash).
WEB_ORIGIN="http://localhost:3000"

# Where uploads and results are written. Use a mounted volume in production.
DATA_DIR="./data"

# Largest accepted upload, in megabytes.
MAX_UPLOAD_MB="250"

# Minutes before a job's files are deleted.
FILE_TTL_MINUTES="60"

# Conversions running at once in this process.
WORKER_CONCURRENCY="2"

# Hard stop for a single conversion step, in seconds.
STEP_TIMEOUT_SECONDS="600"

# Uploads allowed per IP per minute.
RATE_LIMIT_UPLOADS_PER_MINUTE="30"

# Set to "true" only when the API sits behind a proxy you control (Railway does).
TRUST_PROXY="false"

# Public URL of the API as the browser reaches it. Read by the web app at build time.
NEXT_PUBLIC_API_URL="http://localhost:4000"
EOF
[ -e .env ] || { cp .env.example .env; echo "create .env (copied from .env.example)"; }

write docker-compose.yml <<'EOF'
# Local Postgres only. The apps run on the host with `pnpm dev`.
services:
  postgres:
    image: postgres:16-alpine
    # The default bridge avoids allocating a subnet, which fails on hosts running many Compose projects.
    network_mode: bridge
    environment:
      POSTGRES_USER: recast
      POSTGRES_PASSWORD: recast
      POSTGRES_DB: recast
    ports:
      - "127.0.0.1:5470:5432"
    volumes:
      - recast-pg:/var/lib/postgresql/data
volumes:
  recast-pg:
EOF

echo "==> packages/config"
write packages/config/package.json <<'EOF'
{
  "name": "@recast/config",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    "./eslint": "./eslint.config.js",
    "./tsconfig.base.json": "./tsconfig.base.json"
  }
}
EOF

write packages/config/tsconfig.base.json <<'EOF'
{
  "$schema": "https://json.schemastore.org/tsconfig",
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2023"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "noEmit": true
  }
}
EOF

write packages/config/eslint.config.js <<'EOF'
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/.next/**', '**/generated/**', '**/next-env.d.ts'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
);
EOF

echo "==> packages/formats"
write packages/formats/package.json <<'EOF'
{
  "name": "@recast/formats",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "lint": "eslint src test",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  }
}
EOF

write packages/formats/tsconfig.json <<'EOF'
{
  "extends": "@recast/config/tsconfig.base.json",
  "include": ["src", "test"]
}
EOF

write packages/formats/eslint.config.js <<'EOF'
export { default } from '@recast/config/eslint';
EOF

write packages/formats/src/index.ts <<'EOF'
export {};
EOF

echo "==> packages/db"
write packages/db/package.json <<'EOF'
{
  "name": "@recast/db",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "generate": "prisma generate",
    "migrate": "prisma migrate dev",
    "deploy:migrations": "prisma migrate deploy",
    "lint": "eslint src",
    "typecheck": "tsc --noEmit"
  }
}
EOF

write packages/db/tsconfig.json <<'EOF'
{
  "extends": "@recast/config/tsconfig.base.json",
  "include": ["src", "prisma.config.ts"]
}
EOF

write packages/db/eslint.config.js <<'EOF'
export { default } from '@recast/config/eslint';
EOF

write packages/db/prisma.config.ts <<'EOF'
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';

// One .env at the repo root serves every workspace.
const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
EOF

write packages/db/prisma/schema.prisma <<'EOF'
generator client {
  provider = "prisma-client"
  output   = "../src/generated"
}

datasource db {
  provider = "postgresql"
}

enum JobStatus {
  QUEUED
  PROCESSING
  DONE
  FAILED
  EXPIRED
}

/// One file conversion. Files live on disk under DATA_DIR/jobs/<id>.
model Job {
  id            String    @id @default(uuid()) @db.Uuid
  status        JobStatus @default(QUEUED)
  sourceFormat  String
  targetFormat  String
  /// Display name only. Never used to build a filesystem path.
  originalName  String
  inputBytes    BigInt
  outputBytes   BigInt?
  outputName    String?
  /// Stored file extension of the result (differs from targetFormat when pages are zipped).
  outputExt     String?
  options       Json      @default("{}")
  /// Engine ids, in order, chosen by the planner.
  plan          String[]
  progress      Int       @default(0)
  error         String?
  createdAt     DateTime  @default(now())
  startedAt     DateTime?
  finishedAt    DateTime?
  expiresAt     DateTime

  @@index([status, createdAt])
  @@index([expiresAt])
}
EOF

write packages/db/src/index.ts <<'EOF'
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';

export * from './generated/client';

export function createDb(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
EOF

echo "==> apps/api"
write apps/api/package.json <<'EOF'
{
  "name": "@recast/api",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsup",
    "start": "node dist/server.js",
    "lint": "eslint src test",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  }
}
EOF

write apps/api/tsconfig.json <<'EOF'
{
  "extends": "@recast/config/tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "test", "tsup.config.ts"]
}
EOF

write apps/api/eslint.config.js <<'EOF'
export { default } from '@recast/config/eslint';
EOF

write apps/api/tsup.config.ts <<'EOF'
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // Workspace packages ship as TypeScript source, so bundle them in.
  noExternal: [/^@recast\//],
});
EOF

write apps/api/railway.json <<'EOF'
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": { "builder": "DOCKERFILE", "dockerfilePath": "apps/api/Dockerfile" },
  "deploy": {
    "preDeployCommand": "pnpm --filter @recast/db deploy:migrations",
    "healthcheckPath": "/health",
    "healthcheckTimeout": 60,
    "restartPolicyType": "ON_FAILURE"
  }
}
EOF

echo "==> apps/web"
write apps/web/package.json <<'EOF'
{
  "name": "@recast/web",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev --port 3000",
    "build": "next build",
    "start": "next start",
    "lint": "eslint app components lib",
    "typecheck": "tsc --noEmit"
  }
}
EOF

write apps/web/tsconfig.json <<'EOF'
{
  "extends": "@recast/config/tsconfig.base.json",
  "compilerOptions": {
    "lib": ["DOM", "DOM.Iterable", "ES2023"],
    "jsx": "preserve",
    "allowJs": true,
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
EOF

write apps/web/eslint.config.js <<'EOF'
export { default } from '@recast/config/eslint';
EOF

write apps/web/next.config.ts <<'EOF'
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const root = fileURLToPath(new URL('../../', import.meta.url));
const rootEnv = `${root}.env`;
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: root,
  transpilePackages: ['@recast/formats'],
  poweredByHeader: false,
};

export default config;
EOF

write apps/web/railway.json <<'EOF'
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": { "builder": "DOCKERFILE", "dockerfilePath": "apps/web/Dockerfile" },
  "deploy": { "healthcheckPath": "/", "restartPolicyType": "ON_FAILURE" }
}
EOF

echo "==> Dependencies (pinned)"
pnpm install --silent

pnpm add -w -D -E --silent \
  turbo@2.11.11 typescript@6.0.3 prettier@3.10.1 \
  eslint@10.15.0 @eslint/js@10.0.1 typescript-eslint@8.73.0 globals@17.14.0

pnpm --filter @recast/config add -D -E --silent \
  @eslint/js@10.0.1 typescript-eslint@8.73.0 globals@17.14.0 eslint@10.15.0 typescript@6.0.3

pnpm --filter @recast/formats add -E --silent zod@4.6.7
pnpm --filter @recast/formats add -D -E --silent \
  @recast/config@workspace:* typescript@6.0.3 eslint@10.15.0 vitest@5.1.0

pnpm --filter @recast/db add -E --silent \
  @prisma/client@7.10.1 @prisma/adapter-pg@7.10.1 pg@8.23.1
pnpm --filter @recast/db add -D -E --silent \
  @recast/config@workspace:* prisma@7.10.1 @types/pg@8.23.1 @types/node@22.20.5 \
  typescript@6.0.3 eslint@10.15.0

pnpm --filter @recast/api add -E --silent \
  @recast/db@workspace:* @recast/formats@workspace:* \
  fastify@5.12.8 @fastify/multipart@10.1.9 @fastify/cors@11.4.3 @fastify/helmet@13.2.0 \
  @fastify/rate-limit@11.2.2 zod@4.6.7 file-type@22.3.0 \
  yaml@2.9.1 smol-toml@1.9.1 fast-xml-parser@5.12.1 papaparse@5.7.1 \
  @prisma/client@7.10.1 @prisma/adapter-pg@7.10.1 pg@8.23.1
pnpm --filter @recast/api add -D -E --silent \
  @recast/config@workspace:* tsx@4.23.15 tsup@9.0.0 typescript@6.0.3 eslint@10.15.0 \
  vitest@5.1.0 pino-pretty@13.2.0 @types/node@22.20.5 @types/papaparse@5.5.2

pnpm --filter @recast/web add -E --silent \
  @recast/formats@workspace:* next@16.4.6 react@19.3.1 react-dom@19.3.1 \
  @fontsource-variable/archivo@5.3.0 @fontsource-variable/hanken-grotesk@5.3.0
pnpm --filter @recast/web add -D -E --silent \
  @recast/config@workspace:* typescript@6.0.3 eslint@10.15.0 \
  @types/node@22.20.5 @types/react@19.3.0 @types/react-dom@19.3.0

echo "==> Prisma client"
pnpm db:generate

cat <<'EOF'

Bootstrap done.

Next:
  1. Install the conversion tools (macOS):
       brew install ffmpeg imagemagick pandoc poppler librsvg fonttools
       brew install --cask libreoffice calibre
  2. Start Postgres:   docker compose up -d
  3. Create tables:    pnpm db:migrate
  4. Run everything:   pnpm dev      (web on :3000, api on :4000)
EOF
