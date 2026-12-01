# FateBot TypeScript

A TypeScript implementation of the FateBot IRC bot for image generation using ComfyUI.

## Features

- **IRC Bot Integration**: Connects to IRC channels and responds to commands (TLS optional, SASL auth optional, socket/IRC-level errors surfaced and logged, auto-reconnect across server restarts)
- **Text Parsing**: Parses user prompts with parameter flags and short aliases (`-w`, `-h`, `-m`, `-n`, `-c`, `-s`), and clamps dimensions and count to safe bounds so an out-of-range prompt is rejected with a clear error instead of requesting gigabytes of VRAM
- **Image Generation**: Generates images via the ComfyUI WebSocket API, composes each batch into a WebP grid, and can delete output again via `--delete` (a prompt id, a number, a date, or `all`)
- **Prompt Queue + Background Worker**: Every request is queued (capped at 16 pending requests) and drained by a single background worker, so the bot stays responsive and jobs run one at a time
- **On-Demand ComfyUI**: ComfyUI runs as a user systemd service that the bot starts on demand and stops after it has been idle, so it never holds GPU memory for no reason
- **VRAM Headroom Gate**: Before (and without) booting ComfyUI, the worker checks that at least `GENERATION_VRAM_MIN_FREE_GIB` of GPU memory is free — refusing (and reporting) the job when a shared GPU is short, so a job doesn't die mid-decode with CUDA OOM
- **Error Handling**: Distinguishes user errors (bad input) from system errors, classifies generation failures (offline / backend / timeout / internal), and automatically retries transient failures (default 2 additional attempts, configurable) with exponential backoff + jitter
- **Structured Logging**: Winston-based logs, optionally appended to rotated JSON files
- **Modular Architecture**: Clean, maintainable code structure with co-located unit-test coverage (Vitest)

## Commands

The bot activates on messages in its configured channel that begin with the trigger word.

### Image generation

```
<trigger> <prompt> [--width=<w>] [--height=<h>] [--model=<m>] [--no <negative_prompt>] [--count=<n>] [--seed=<s>]
```

- Flags also accept short aliases: `-w`, `-h`, `-m`, `-n` (or `--negative`), `-c`, `-s`.
- `--width` / `--height` must be integers in `32`–`8192`; `--count` must be in `1`–`64`. Out-of-range or non-numeric values are rejected with a `UserError` echoed back to the channel.
- `--seed` is an integer; the default (`-1`) means random.

### Control commands

These flags are detected anywhere in a trigger message and handled as commands:

| Flag | Description |
|------|-------------|
| `--help` | Shows prompt syntax, an example, and the control flags |
| `--models` | Lists the available model names (from `modelConfiguration.json`) |
| `--start-comfyui` | Starts the ComfyUI service immediately (no-op if already running) |
| `--stop-comfyui` | Stops the ComfyUI service to free GPU memory (starts again on the next image request) |
| `--delete <prompt_id>` | Deletes one generated batch by its prompt id (e.g. `8cc05ada-…`) |
| `--delete <n>` | Deletes the last **n** generated batches (grouped by batch id) |
| `--delete <YYYY-MM-DD>` | Deletes every batch generated on that date |
| `--delete all` | Clears the whole art folder |

Control flags are matched on a **whole whitespace-delimited token** (case-insensitive), so a prompt that merely *contains* a flag word (e.g. "a picture of a --help page") is still treated as a generation request.

### Generation defaults

| Parameter | Default |
|-----------|---------|
| Model | `paSanctuary` |
| Width / Height | `1024` / `1024` |
| Count | `4` (four images composed into one grid) |
| Seed | Random |
| Output format | `webp` |

## Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. (Optional) build the TypeScript code to `dist/`:
   ```bash
   npm run build
   ```

## ComfyUI Requirements

The bot expects ComfyUI to be available as a **user systemd service** run by the same user as the bot (unit name configurable via `COMFYUI_UNIT_NAME`). A minimal unit template:

```ini
# ~/.config/systemd/user/comfyui.service
[Unit]
Description=ComfyUI (start/stop controlled by FateBot)
After=network-online.target

[Service]
WorkingDirectory=/path/to/comfyui
ExecStart=/path/to/your/comfyui-launch.sh
Restart=on-failure

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
loginctl enable-linger <botuser>   # keep the user session alive for --user units
```

The bot itself never assumes the service is running: it probes ComfyUI's `/system_stats` endpoint and starts the service on demand.

## Configuration

Configuration is read from environment variables, validated with **zod** (lazily, on first access), and is available via a `.env` file in the project root. `npm start` loads `.env` for you (`tsx --env-file=.env`).

1. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
2. Edit `.env` with your settings. An invalid value fails fast with a readable `❌ Invalid environment variables` message.

### Available Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `SERVER` | IRC server address | `address` |
| `PORT` | IRC server port (use `6697` for TLS) | `6667` |
| `TLS` | Force IRC TLS on/off (defaults on when `PORT=6697`, off otherwise) | (auto) |
| `CHANNEL` | IRC channel to join | `#channel` |
| `NICK` | Bot's nickname | `nick` |
| `TRIGGER_WORD` | Command trigger word | `!trigger` |
| `SASL_ACCOUNT` | SASL account name (optional) | (unset) |
| `SASL_PASSWORD` | SASL password (optional) | (unset) |
| `COMFYUI_ADDRESS` | ComfyUI server address | `comfyAddress` |
| `COMFYUI_PORT` | ComfyUI server port | `8188` |
| `COMFYUI_DOMAIN_PATH` | Public URL prefix reported back to IRC users | `mock_domain_path` |
| `COMFYUI_FOLDER_PATH` | Local path where images are saved | `/path/to/files/` |
| `COMFYUI_WORKFLOW_PATH` | Directory containing the ComfyUI workflow JSON files (one per model) | `src/workflows` |
| `MODEL_CONFIG_PATH` | Path to the `modelConfiguration.json` file (checkpoint/VAE/workflow/sampler per model) | `modelConfiguration.json` |
| `COMFYUI_UNIT_NAME` | Name of the ComfyUI user systemd unit (without `.service`) | `comfyui` |
| `COMFYUI_IDLE_MINUTES` | Idle minutes before the bot stops ComfyUI to free VRAM | `10` |
| `COMFYUI_START_TIMEOUT_SECONDS` | Max seconds to wait for ComfyUI to become ready after start | `120` |
| `COMFYUI_START_POLL_INTERVAL_MS` | Milliseconds between readiness polls while the service comes up | `2000` |
| `COMFYUI_WS_CONNECT_TIMEOUT_MS` | Max ms the ComfyUI WebSocket job-fetch waits to complete its handshake | `10000` |
| `COMFYUI_WS_IMAGE_TIMEOUT_MS` | Max ms the ComfyUI WebSocket job-fetch waits for the image(s) to stream back | `300000` |
| `LOG_LEVEL` | Winston log level (`error`, `warn`, `info`, `debug`) | `info` |
| `LOG_TO_FILE` | Also write JSON logs to `./logs/combined.log` and `./logs/error.log` (rotated, 5 files) | `false` |
| `GENERATION_MAX_RETRIES` | Retries after the first attempt for a transient (retryable) failure | `2` |
| `GENERATION_RETRY_BASE_MS` | Base backoff before the 1st retry (doubles per retry, jittered) | `2000` |
| `GENERATION_VRAM_MIN_FREE_GIB` | Minimum free GPU memory (GiB) required before a generation starts (and before ComfyUI is booted); refusal below the threshold is reported to the channel. `0` disables the check; on a GPU-less host the read reports "unknown" and the check skips | `4` |

Models are configured in `modelConfiguration.json` (checkpoint, VAE, workflow, sampler settings and default prompts per model name).

## Usage

### Production (recommended)
Runs the TypeScript source directly with `tsx`, which loads `.env` for you — no build step needed:
```bash
npm start
```

### Development (build then run)
Compiles to `dist/` and runs the compiled output:
```bash
npm run dev
```

### Watch Mode (compile-only watch)
```bash
npm run watch
```

## Project Structure

```
src/
├── bot.ts                         # Entry point
├── bot-client.ts                  # IRC connection + component wiring
├── shutdown.ts                    # Process signal + error handlers (graceful shutdown)
├── irc-framework.d.ts             # Type-only contract for the untyped `irc-framework` dep (P2-1)
├── config/
│   ├── env.ts                     # Zod environment validation (lazy-loaded Proxy)
│   ├── constants.ts               # BOT_CONFIG, COMFYUI_CONFIG, RETRY, VRAM gate, help text
│   ├── logger.ts                  # Winston logger (console + optional rotated JSON files)
│   └── model-loader.ts            # Model configuration loading
├── handlers/
│   ├── message-handler.ts         # Routes incoming messages to commands or generation
│   └── command-handler.ts         # --help, --models, start/stop ComfyUI, --delete, generation
├── image-generation/
│   ├── comfyui-client.ts          # ComfyUI WebSocket client (clientId via node:crypto)
│   ├── workflow-loader.ts         # Workflow data loading
│   ├── prompt-processor.ts        # Prompt preparation for the workflow
│   ├── image-generator.ts         # Generation orchestrator (batch + grid)
│   ├── image-grid.ts              # Grid/montage composition (sharp)
│   └── filename-utils.ts          # Filename + public URL helpers
├── managers/
│   ├── comfyui-service-manager.ts # Start/stop/readiness of the ComfyUI user service + VRAM headroom gate
│   ├── comfyui-vram.ts            # Best-effort GPU free/total memory probe (rocm-smi, nvidia-smi) + InsufficientVRAMError
│   └── inactivity-manager.ts      # Stops ComfyUI after the queue has been idle
├── queue/
│   ├── queue.ts                   # Prompt queue (FIFO, capped at MAX_QUEUE_LIMIT=16) with idle callbacks
│   └── worker.ts                  # Background worker that drains the queue (retries + backoff)
├── text-filter/
│   └── prompt-parser.ts           # Prompt + flag parsing (with safe bounds)
├── types/
│   ├── index.ts                   # Shared domain types (FilteredPrompt, ModelConfiguration, WorkflowData, …)
│   ├── errors.ts                  # FateBotError base, UserError, SystemError
│   └── irc.ts                     # Re-exports of the `irc-framework` client/event types (single source of truth: irc-framework.d.ts)
├── utils/
│   ├── error-utils.ts             # Failure classification (vram / offline / backend / timeout / internal)
│   └── artwork-deleter.ts         # Deletes generated images (batch id, last N, date, or "all")
├── workflows/                     # ComfyUI workflow JSONs referenced by name (SDXL, Anima, …)
│   ├── Anima.json
│   ├── Anima-turbo.json
│   ├── netayume_lumina.json
│   └── SDXL.json
```

Repo root: `tsconfig.json`, `tsconfig.build.json`, `tsconfig.tests.json`, `vitest.config.mts`, `vitest.setup.ts`, `biome.json`, `modelConfiguration.json`, `.env.example`.

## Dependencies

Production (`dependencies` in `package.json`):

- `irc-framework` - IRC client
- `ws` - WebSocket client for ComfyUI
- `sharp` - Image processing (grid composition, WebP output)
- `winston` - Structured logging
- `zod` - Environment variable validation
- `@types/ws` - Type definitions (kept in `dependencies` for its runtime types)

Development tooling (`devDependencies`):

- `tsx` - Direct TypeScript execution for `npm start` (loads `.env` via `--env-file`)
- `typescript` - `npm run build` / `typecheck`
- `vitest` (`vite`) - Unit tests
- `@biomejs/biome` - Lint + format
- `@types/node` - Node type definitions

> `irc-framework` ships no TypeScript definitions: its client contract is declared in
> `src/irc-framework.d.ts` (type-only, single source of truth), re-exported by
> `src/types/irc.ts` for internal call sites.

## Architecture

The bot is modular and async-first, with a strict separation between *receiving* requests and *doing* the work:

1. **Message intake**: `bot-client.ts` maintains the IRC connection (TLS, SASL, reconnectable logging of socket/IRC-level errors) and hands `message` events to `message-handler.ts`
2. **Routing + parsing**: `message-handler.ts` routes command flags (`--help`, `--models`, `--start-comfyui`, `--stop-comfyui`, `--delete`) or hands the prompt to `command-handler.ts`, which parses flags via `prompt-parser.ts` (enforcing safe bounds) and adds a `PromptQueueItem` to the queue
3. **Background worker**: `worker.ts` drains the queue one item at a time — the only component that talks to ComfyUI for generation:
   - **VRAM headroom gate** first: `comfyui-service-manager.ts` `ensureHeadroom()` refuses the job (no ComfyUI boot, no GPU time) when free GPU memory is below `GENERATION_VRAM_MIN_FREE_GIB` — a refusal is reported to the channel, and is only retried when the machine was close to the threshold (the occupier might exit during backoff). The read is best-effort via `comfyui-vram.ts` (`rocm-smi`/`nvidia-smi`): unknown GPU → check skipped, never blocks every image
   - `comfyui-service-manager.ts` probes `/system_stats`; if ComfyUI is down it starts the user systemd service and polls until it reports ready (or stops the service and fails, to avoid a crash loop)
   - `image-generator.ts` runs the workflow via WebSocket (batch generation, then `image-grid.ts` composes multiple images into one grid). The job-fetch itself is timeout-bounded and always settles — it rejects on a connect timeout (socket never opened), an image-stream timeout (no image in time), immediately on a backend `execution_error` (e.g. CUDA OOM carrying the backend's own reason), or if the socket closes mid-job — so a stalled backend can never hang the worker
   - Transient failures (connection refused/reset, timeouts, HTTP 408/429/5xx, close-threshold VRAM refusals) are retried up to `GENERATION_MAX_RETRIES` × 1 (default 2 more attempts) with exponential backoff + jitter; other failures are classified (`error-utils.ts`) and reported to the channel with a short reason
4. **Idle shutdown**: `inactivity-manager.ts` listens to the queue's idle signal and stops the ComfyUI service after `COMFYUI_IDLE_MINUTES` with no activity, freeing GPU memory for the rest of the machine
5. **Graceful shutdown**: `shutdown.ts` wires `SIGINT`/`SIGTERM` (plus `uncaughtException`/`unhandledRejection` for defence-in-depth) into `FateBot.shutdown()`, which stops the generation worker, disables the inactivity timer, and quits the IRC connection — an in-flight generation always finishes and is reported first

All operations are asynchronous and non-blocking, so the bot remains responsive while images are generating.

## Example Usage

```
User: !fate a beautiful landscape --width=1024 --height=768 --model=paSanctuary --no=ugly, blurry --count=2
Bot:  Mizu: Starting image generation... You are #1 in the queue.
Bot:  Mizu: Your image is ready! http://your.domain/path/1a2b3c..._0.webp
```

If ComfyUI was stopped, you will see an additional line while it comes up:

```
Bot:  Mizu: ComfyUI was offline — starting it up now, generation will take a little longer...
```

## Development

The codebase is written in TypeScript with strict type checking. Every module has a co-located unit test, written with Vitest (`*.test.ts`). Formatting and linting use Biome (`biome.json`):

- The codebase style is preserved (4-space indent, single quotes, semicolons).
- A couple of Biome rules are deliberately disabled (documented here):
    - **`noStaticOnlyClass` (off)** — several collaborators (`ImageGrid`, `PromptParser`, `WorkflowLoader`, …) are pure namespaces of static helpers. Refactoring each to a plain namespace object would keep the same call shape (`X.method`) but drop the class identity the project uses as a conceptual module; keeping the class is simpler than that churn. Inside those static helpers, sibling calls use the explicit class name (`ImageGrid.determineGridLayout`), so `noThisInStatic` (still on) reports nothing.
    - **`useArrowFunction` (off, in `**/*.test.ts` only)** — Vitest constructor mocks must be `function` expressions, not arrows, because production code does `new ComfyUIClient(...)` and the mock it replaces must be constructible under `new` (arrows throw a `TypeError`). Biome can't detect that usage, so we scope the disable to test files in `biome.json` and leave the rule fully enforced on production code.

Everything else in Biome's recommended presets is on.

### Building
```bash
npm run build        # compiles src/ (production) to dist/
```

### Type-checking
```bash
npm run typecheck    # full type-check of production + test code (no emit)
```

### Running Tests
```bash
npm test             # vitest run
```

### Lint / Format
```bash
npm run lint         # check (read-only)
npm run lint:fix     # check + apply safe fixes
npm run format       # format only
```
