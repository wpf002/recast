# Recast

Recast converts files from one format to another: drop files in, pick a target format, download the result. It covers images, video, audio, documents, spreadsheets, presentations, ebooks, archives, data files, and fonts, and chains tools together when no single tool can do a conversion directly.

## Status

MVP, working locally end to end.

| Checked                                                                                            | Result                                                                                                      |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`                                           | Pass                                                                                                        |
| `scripts/smoke.mjs`: 86 real conversions, refusals, and a mid-conversion delete                    | 85 pass on macOS with every engine installed. WAV to OGG is skipped there (see [Local setup](#local-setup)) |
| Browser run: pick formats, convert five mixed files, download; light, dark, 380px and 320px widths | Pass, against dev and production builds                                                                     |
| `prisma migrate deploy`, then a schema diff                                                        | Pass, no drift                                                                                              |
| Docker images, Railway deploy                                                                      | **Not built or deployed.** Written, never run                                                               |

## Stack

| Layer            | Choice                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------- |
| Language         | TypeScript (strict)                                                                    |
| Package manager  | pnpm 10                                                                                |
| Monorepo         | Turborepo                                                                              |
| Web              | Next.js 16 (App Router)                                                                |
| API              | Fastify 5                                                                              |
| ORM              | Prisma 7 (pg driver adapter)                                                           |
| Database         | Postgres 16                                                                            |
| Hosting          | Railway (Docker)                                                                       |
| Conversion tools | FFmpeg, ImageMagick, LibreOffice, Pandoc, Poppler, librsvg, bsdtar, fontTools, Calibre |

## Local setup

```bash
git clone git@github.com:wpf002/recast.git && cd recast
nvm use                       # Node 22
corepack enable
pnpm install
cp .env.example .env

# conversion tools (macOS)
brew install ffmpeg imagemagick pandoc poppler librsvg fonttools
brew install --cask libreoffice calibre

docker compose up -d          # Postgres on 127.0.0.1:5470
pnpm db:generate
pnpm db:migrate
pnpm dev                      # web http://localhost:3000, api http://localhost:4000
```

Any tool you skip is detected at startup. Its conversions are hidden in the UI and rejected by the API; everything else keeps working. The API logs what it found, and `GET /v1/capabilities` returns it.

Homebrew's `ffmpeg` has no Vorbis or Theora encoder, so OGG and OGV targets stay hidden on macOS. `ffmpeg-full` lists both libraries as dependencies. It is keg-only, so put its `bin` directory first in `PATH` before `pnpm dev`. Recast has not been run against it.

On macOS, `bsdtar` is the built-in `/usr/bin/tar`; Recast finds it under either name.

### Smoke test

With `pnpm dev` running:

```bash
node scripts/smoke.mjs
```

It builds sample files with the local tools, converts them through the API, and checks the refusals (wrong content for the extension, bad options, nonsense pairs). Binary results are checked against their format's file signature. It makes about 100 uploads, so raise `RATE_LIMIT_UPLOADS_PER_MINUTE` in `.env` first or it will hit the limiter.

## Environment variables

All variables live in one `.env` at the repo root.

| Name                            | Required | Default                 | What it is                                                           |
| ------------------------------- | -------- | ----------------------- | -------------------------------------------------------------------- |
| `DATABASE_URL`                  | yes      | local compose DB        | Postgres connection string. On Railway: `${{Postgres.DATABASE_URL}}` |
| `API_HOST`                      | no       | `0.0.0.0`               | API listen host                                                      |
| `API_PORT`                      | no       | `4000`                  | API listen port (`PORT` wins if set, as on Railway)                  |
| `WEB_ORIGIN`                    | yes      | `http://localhost:3000` | Exact origins allowed by CORS, comma separated                       |
| `DATA_DIR`                      | no       | `./data`                | Upload and result storage. Mount a volume here in production         |
| `MAX_UPLOAD_MB`                 | no       | `250`                   | Largest accepted upload                                              |
| `FILE_TTL_MINUTES`              | no       | `60`                    | Minutes before a job's files are deleted                             |
| `WORKER_CONCURRENCY`            | no       | `2`                     | Conversions running at once                                          |
| `STEP_TIMEOUT_SECONDS`          | no       | `600`                   | Hard stop per conversion step                                        |
| `RATE_LIMIT_UPLOADS_PER_MINUTE` | no       | `30`                    | Uploads per IP per minute                                            |
| `TRUST_PROXY`                   | no       | `false`                 | `true` behind Railway's proxy so rate limits see real client IPs     |
| `NEXT_PUBLIC_API_URL`           | yes      | `http://localhost:4000` | API URL as the browser reaches it. Baked in at web build time        |

## Project structure

```
apps/web            Next.js UI: converter, pair pages (/heic-to-png), format index
  app/tokens.css    Every color, size, and spacing value
  components/       Converter, FormatPicker, OptionsPanel
apps/api            Fastify API: uploads, job queue, worker, conversion engines
  src/engines       One file per tool. An engine probes its tool and runs one step
  src/lib           Exec wrapper, content sniffing, storage, worker, config
  src/routes        HTTP routes
packages/formats    Format catalog, conversion graph, planner, option schemas (shared by web and api)
packages/db         Prisma schema, migrations, client factory
packages/config     Shared tsconfig and ESLint config
scripts/            bootstrap.sh, smoke.mjs
data/               Local job files (gitignored)
```

Shared types live with the catalog in `packages/formats` instead of a separate `packages/types`, because the types are derived from the catalog data.

## API

| Route                       | What it does                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| `POST /v1/jobs`             | Multipart upload: fields `to` and `options` (JSON), then `file`. Returns the job          |
| `GET /v1/jobs?ids=a,b`      | Status for up to 50 jobs. The UI polls this once a second                                 |
| `GET /v1/jobs/:id`          | One job                                                                                   |
| `GET /v1/jobs/:id/download` | The result, always as an attachment                                                       |
| `DELETE /v1/jobs/:id`       | Delete the job's files now, or as soon as the running tool ends if it is still converting |
| `GET /v1/capabilities`      | Engines found on this machine, upload limit, file lifetime                                |
| `GET /health`               | Database ping                                                                             |

There are no accounts. A job id is a random UUID and acts as the only credential for that job.

## Conversion engines

| Engine            | Tool         | Covers                                                                                         |
| ----------------- | ------------ | ---------------------------------------------------------------------------------------------- |
| `image`           | ImageMagick  | PNG, JPG, WEBP, GIF, TIFF, BMP, ICO, HEIC, AVIF, PSD, TGA, images to PDF                       |
| `svg`             | rsvg-convert | SVG to PNG, PDF, EPS                                                                           |
| `video` / `audio` | FFmpeg       | MP4, MOV, MKV, WEBM, AVI, GIF, MP3, WAV, FLAC, AAC, M4A, OGG, OPUS and more                    |
| `office`          | LibreOffice  | Word, Excel, PowerPoint, OpenDocument, RTF, CSV, to each other and to PDF; PDF to DOCX/DOC/ODT |
| `markup`          | Pandoc       | Markdown, HTML, DOCX, EPUB, RST, LaTeX, Org, ODT, FB2                                          |
| `pdf`             | Poppler      | PDF to PNG, JPG, TIFF, SVG, TXT, HTML. Multi-page results come back as one ZIP                 |
| `archive`         | bsdtar       | ZIP, 7Z, TAR, TAR.GZ, TAR.BZ2, TAR.XZ, RAR (read)                                              |
| `data`            | built in     | JSON, YAML, TOML, XML, CSV, TSV                                                                |
| `font`            | fontTools    | TTF, OTF, WOFF, WOFF2 (rewraps; does not redraw TrueType as PostScript outlines)               |
| `ebook`           | Calibre      | EPUB, MOBI, AZW3, FB2                                                                          |

The planner in `packages/formats` finds the cheapest chain of up to three steps, so DOCX to PNG runs LibreOffice then Poppler, and XLSX to JSON runs LibreOffice then the data engine. Pairs that make no sense (MP3 to XLSX) are not offered.

Four things Recast works around:

- Linux distro builds of Pandoc cannot write DOCX, ODT, or EPUB under `--sandbox`. Recast tests each writer at startup and routes those through LibreOffice or Calibre when they fail.
- LibreOffice's text export never finishes on a document with a table (seen with 26.8 on macOS). TXT goes through Pandoc or Poppler instead.
- LibreOffice's PDF to DOCX export hides text behind shaded cells and clips line ends. `lib/docx-layout.ts` repairs the file. The result looks like the PDF, but each line is its own text box, so text does not reflow when edited.
- Calibre's PDF output needs a headless browser engine, so ebook to PDF goes ebook, DOCX, PDF instead.

## Deploy

Two Railway services plus the Postgres plugin, all from this repo:

| Service | Config                  | Notes                                                                                                                                                 |
| ------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api`   | `apps/api/railway.json` | Dockerfile build. Attach a volume at `/data`. Set `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `WEB_ORIGIN` (the web service's URL), `TRUST_PROXY=true` |
| `web`   | `apps/web/railway.json` | Dockerfile build. Set `NEXT_PUBLIC_API_URL` to the api service's public URL; it is a build argument                                                   |

Migrations run as the api service's pre-deploy command (`prisma migrate deploy`). Deploy with `railway up --service api` and `railway up --service web`, or connect the repo and point each service at its config file.

The API image is large (LibreOffice and Calibre). Drop `calibre` from `apps/api/Dockerfile` to lose MOBI and AZW3 and about a gigabyte.

## Security notes

Every upload is untrusted input to a stack of C and C++ parsers. What is in place:

- Tools run through `lib/exec.ts`: argument arrays, no shell, scrubbed environment, own process group, hard timeout that kills the whole group.
- Uploads are stored under a server-generated UUID as `input.<ext>`. The client's file name is display text only.
- File contents must match the claimed format's magic-byte family before any tool runs.
- FFmpeg gets a pinned demuxer and `-protocol_whitelist file`, so a playlist or concat script cannot pose as media.
- ImageMagick gets an explicit coder per input and a policy that disables delegates, URL and script coders, and caps memory, disk, and pixels.
- LibreOffice runs with a throwaway profile that disables macros and untrusted linked content. Pandoc runs with `--sandbox`.
- Archives are sized before extraction, extracted without `-P`, and entry names are passed by NUL-separated file, never as arguments.
- Rate limiting per IP, strict CORS origin list, downloads always sent as attachments with `nosniff`.

What is not in place yet and matters before real traffic:

- No egress block. A crafted document can still make LibreOffice attempt outbound requests. Deny outbound network for the api service at the platform level.
- No per-process memory or CPU limit beyond the container's. A decompression bomb inside an image or PDF is bounded only by the tool's own limits and the timeout.
- No malware scanning and no abuse controls beyond the rate limit.

## Conventions

- **Never put a user-supplied string in a filesystem path or a shell.** See `lib/storage.ts` and `lib/exec.ts`.
- **A format must be in the catalog before anything accepts it.** Add it to `packages/formats/src/catalog.ts`, add edges in `graph.ts`, and add its magic-byte family in `apps/api/src/lib/sniff.ts`.
- **Engines only run a step.** They don't decide what's allowed; the graph does. If an engine reads a new format, pin its decoder (coder prefix, `-f`, `--from`) instead of letting the tool guess.
- **Options are validated with zod on the API** (`packages/formats/src/options.ts`). The UI sends the same shape, but the API never trusts it.
- **Errors shown to users are short and generic** unless thrown as `UserError`. Tool output goes to the server log only.
- **UI copy is Title Case on buttons, links, and page titles.** Colors, sizes, and spacing come from `apps/web/app/tokens.css`; no raw values in components.
- **One API process owns the queue.** Claiming is safe across processes (`FOR UPDATE SKIP LOCKED`), but on startup the API requeues every job marked `PROCESSING`, and files live on one volume. Change both before running replicas.
