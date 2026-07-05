# CONTEXT.md

This document provides a comprehensive technical reference for the `cpu-temp-tool` project, designed for LLMs performing agentic development (code generation, refactoring, debugging, or feature extension).

---

## 1. Project Overview

`cpu-temp-tool` is a single-file TypeScript CLI application that renders a real-time interactive terminal dashboard (TUI) for monitoring AMD CPU temperatures, RAM usage, and CPU usage. It is intentionally minimal: one source file, zero third-party runtime dependencies, and a pure Node.js implementation.

**Purpose:** Give AMD system owners a quick, dependency-free way to visualize thermal and resource metrics in the terminal.

---

## 2. File Structure

```
cpu-temp-tool/
├── src/
│   └── index.ts          # Single-file monolith (307 lines). All application logic lives here.
├── dist/                  # Compiled output (gitignored). Produced by `tsc`.
├── node_modules/          # Dependencies (gitignored).
├── package.json           # Project manifest. Declares bin, scripts, devDependencies.
├── tsconfig.json          # TypeScript configuration (ES2022, ESM, strict).
├── package-lock.json      # Lockfile.
├── .gitignore             # Excludes node_modules/ and dist/.
├── README.md              # User-facing documentation.
└── CONTEXT.md             # This file — developer/LLM reference.
```

### Key Files

- **`src/index.ts`** — The entire application. Contains data collection, parsing, rendering, and input handling.
- **`package.json`** — Defines `"type": "module"` (ESM), the `cpu-temp` bin entry, and scripts for dev (`tsx`) and prod (`node dist/index.js`).
- **`tsconfig.json`** — TypeScript compiler options targeting ES2022.

---

## 3. Architecture Deep-Dive

### 3.1 Single-File Monolith Pattern

The entire application is contained in `src/index.ts` (~307 lines). This is a deliberate design choice:

- No module splitting — simplifies the build and eliminates import complexity.
- All functions are defined as top-level `function` declarations.
- State is held in module-scoped variables (e.g., `prevCpu` for delta-based CPU calculation).
- The `main()` async function is the entry point, called at the bottom of the file after all definitions.

### 3.2 Key Functions

#### `getSensorsOutput()` (lines 36–43)

Runs the `sensors` command via `child_process.exec` (promisified). Returns the full stdout as a string. On failure, returns an empty string. This is the only external command invocation.

#### `parseSensors(output)` (lines 45–65)

Parses the `sensors` output line-by-line using two regex patterns:
- `Tdie:` — captures the temperature value. Takes the **highest** Tdie value if multiple entries exist.
- `Coolant temp:` — captures the coolant temperature (single value).

Returns `{ tdieC: number | null, coolantC: number | null }`.

#### `getMemoryInfo()` (lines 67–88)

Reads `/proc/meminfo` synchronously via `readFileSync`. Extracts `MemTotal` and `MemAvailable` (in kB) using regex. Computes:
- `totalGB` = MemTotal / (1024^3)
- `usedGB` = (MemTotal - MemAvailable) / (1024^3)
- `pct` = (usedGB / totalGB) * 100

Values are rounded to 1–2 decimal places.

#### `getCpuUsage()` (lines 92–120)

Reads `/proc/stat` synchronously. Extracts the `cpu ` (aggregate) line and parses the 7 fields: user, nice, system, idle, iowait, irq, softirq.

Uses a **delta-based** calculation:
1. First call stores the baseline (`prevCpu`) and returns 0.
2. Subsequent calls compute `deltaIdle` and `deltaTotal` since the last read.
3. CPU usage = `(deltaTotal - deltaIdle) / deltaTotal * 100`.

The `prevCpu` state is module-scoped (line 90).

#### `renderFrame(info, error)` (lines 144–190)

Renders the entire TUI frame to stdout:
1. Clears screen with `\x1b[2J\x1b[H` (clear entire screen, move cursor to home).
2. Draws a box-drawing header: `TIE`/`TIE` corners, `─`/`─` edges, `║` sides.
3. If `error` is set, displays the error message in red.
4. If `info` is null (initial state), displays a loading message.
5. Otherwise, renders all metrics with color-coded values.

The `coolantColor` function is **defined inside** `renderFrame` (lines 164–168), which is an unusual but functional pattern in this monolith.

#### `readKeys()` (lines 192–250)

An async generator that reads raw stdin in non-blocking mode:
1. Sets `stdin.setRawMode(true)` to receive individual characters.
2. Listens for `data` events on stdin.
3. Handles escape sequences: detects `\x1b` (ESC) and buffers up to 2 bytes to capture arrow keys (`\x1b[A`, `\x1b[B`, etc.).
4. Uses a queue + Promise pattern to allow `await`-based consumption in the main loop.
5. On exit, restores raw mode and pauses stdin.

If stdin is not a TTY, the process exits immediately (line 218).

### 3.3 Data Flow

```
┌──────────────────────────────────────────────────┐
│                    main()                         │
│                                                   │
│  1. readKeys() starts async generator             │
│  2. infoLoop() starts — fetches every 1 second    │
│  3. Initial renderFrame(null, null)               │
│  4. For each keypress:                            │
│     - If 'q'/'Q' → cleanup + exit                 │
│     - Otherwise: ignore (no other actions)        │
│                                                   │
│  infoLoop():                                      │
│    while (true):                                  │
│      info = await getSystemInfo()                 │
│      renderFrame(info, error)                     │
│      await sleep(1000)                            │
└──────────────────────────────────────────────────┘
```

### 3.4 `getSystemInfo()` (lines 122–136)

Orchestrates all data collection. Awaits `getSensorsOutput()` (async) and synchronously calls `getMemoryInfo()` and `getCpuUsage()`. Returns a `SystemInfo` interface.

---

## 4. Tech Stack

| Layer           | Technology                                  |
|-----------------|---------------------------------------------|
| Language        | TypeScript 6.0.3                            |
| Runtime         | Node.js (ESM, `type: "module"`)             |
| Dev runner      | tsx 4.x (TypeScript execution)              |
| Build           | tsc (TypeScript compiler)                   |
| Target          | ES2022                                      |
| Dependencies    | Zero runtime dependencies                   |
| Dev dependencies| @types/node, tsx, typescript                |
| External tool   | lm-sensors (`sensors` command)              |

### TypeScript Configuration (tsconfig.json)

The project targets ES2022 with ESM module resolution. Node.js type definitions are provided via `@types/node`.

---

## 5. Data Sources Explained

### `/proc/meminfo` Format

Key-value file with entries like:

```
MemTotal:       32768000 kB
MemAvailable:   16384000 kB
Buffers:         1024000 kB
...
```

Only `MemTotal` and `MemAvailable` are parsed. Values are in kilobytes.

### `/proc/stat` Format (cpu line)

```
cpu  123456 789 234567 8901234 5678 90 123
     user  nice system idle iowait irq softirq
```

The first field is always `cpu` (aggregate across all cores). Fields 2–8 are cumulative jiffies since boot.

### `sensors` Command Output

Typical output for an AMD system with AIO cooling:

```
k10temp-pci-00c3
Core Temperatures
Tdie:       +45.6°C

nct6798-isa-0a20
Core Temperatures
Coolant temp:  38.0°C
```

The parser uses regex to extract numeric values after the label.

---

## 6. TUI Rendering Approach

### ANSI Escape Codes

- `\x1b[2J` — Clear entire screen
- `\x1b[H` — Move cursor to home position (0,0)
- `\x1b[1m` — Bold
- `\x1b[2m` — Dim
- `\x1b[31m` — Red, `\x1b[32m` — Green, `\x1b[33m` — Yellow, `\x1b[36m` — Cyan
- `\x1b[0m` — Reset

### Box Drawing Characters

Uses Unicode box-drawing characters:
- `╔`, `╗`, `╚`, `╝` — Corners
- `─` — Horizontal
- `║` — Vertical

### Screen Clearing Strategy

Each frame writes `\x1b[2J\x1b[H` to clear and reposition. This avoids flicker from `\x1b[2J` alone (which causes a visible flash) by immediately moving the cursor to the top after clearing.

---

## 7. Input Handling

### Raw Stdin

`stdin.setRawMode(true)` disables line buffering and echo, allowing the application to receive individual keystrokes in real time.

### Async Generator Pattern

`readKeys()` returns an `AsyncGenerator<string>` that yields individual key characters. The main loop uses `for await` to consume them. This decouples input reading from the render loop.

### Escape Sequence Handling

The `escState` variable (lines 211–239) implements a simple state machine:
- State 0: Normal — any character is enqueued directly.
- State 1: After ESC (`\x1b`) — waiting for `[` to confirm CSI sequence.
- State 2: After ESC + `[` — the next character completes the sequence (e.g., `A` for Up arrow).

Non-CSI escape sequences (ESC followed by anything other than `[`) are discarded.

### Exit Conditions

- `q` or `Q` character received.
- `SIGINT` signal (Ctrl+C).
- Non-TTY stdin (exits immediately at startup).

---

## 8. Color Coding System and Thresholds

### Source Code Thresholds (authoritative — `src/index.ts`)

**CPU Tdie** (`tempColor`, line 24–28):
- Red: >= 90°C
- Yellow: >= 80°C
- Green: < 80°C

**Coolant Temp** (`coolantColor`, line 164–168):
- Red: >= 60°C
- Yellow: >= 45°C
- Green: < 45°C

**RAM Usage** (`usageColor`, line 30–34):
- Red: >= 90%
- Yellow: >= 70%
- Green: < 70%

**CPU Usage** (`usageColor`, line 30–34):
- Red: >= 90%
- Yellow: >= 70%
- Green: < 70%

### Important Note on Threshold Discrepancy

The **source code** (`src/index.ts`) uses thresholds of **90/80** for CPU temp and **90/70** for usage. The **compiled dist** (`dist/index.js`) may have been built with different thresholds (85/70 for CPU temp). **Always reference the source code thresholds as authoritative.** If modifying thresholds, edit `src/index.ts` and rebuild with `npm run build`.

---

## 9. Development Workflow

### Development (tsx)

```bash
npm run start
```

- Uses `tsx` to run `src/index.ts` directly with TypeScript support.
- No compilation step required.
- Changes to source are reflected immediately on restart.

### Production Build

```bash
npm run build    # Runs `tsc` to compile to dist/
npm run start:prod  # Runs `node dist/index.js`
```

- `tsc` compiles TypeScript to JavaScript in the `dist/` directory.
- The compiled output is a single `dist/index.js` file.
- The `cpu-temp` binary in `package.json` points to `./dist/index.js`.

### Build Pipeline

1. `tsc` reads `tsconfig.json` for compilation settings.
2. Outputs ES2022-compatible JavaScript to `dist/`.
3. No bundler is used — the output is a single flat file.

---

## 10. Known Notes

1. **Source vs. dist thresholds:** The source code (`src/index.ts`) uses CPU temp thresholds of 90/80 and usage thresholds of 90/70. The dist version may differ. Source is authoritative.
2. **`sensors` dependency:** The tool silently returns `null` for temperatures if `sensors` is not installed or detects no sensors. The dashboard will show "N/A" for those fields.
3. **First CPU reading:** `getCpuUsage()` returns 0 on the first call because it needs a baseline delta. This means the initial frame will show 0% CPU usage.
4. **Coolant color function scope:** `coolantColor` is defined inside `renderFrame` (line 164) rather than at module scope. This is functional but unconventional.
5. **No bar charts:** Despite the `buildBar` helper function (line 138), the current rendering does not use it. It is unused dead code.
6. **lm-sensors detection:** Users must run `sudo sensors-detect` after installing lm-sensors for the tool to detect AMD sensors.
7. **Single-file limitation:** All logic in one file makes the codebase easy to read but harder to unit test in isolation.

---

## 11. Potential Improvements and Extensions

An LLM considering modifications to this project might explore:

### Feature Additions
- **Multiple CPU packages:** Parse all `Tdie` entries from `sensors` output (currently takes the highest). Could display per-CCD temperatures.
- **GPU monitoring:** Add `nvidia-smi` or `rocm-smi` output parsing for GPU temperature and utilization.
- **Fan speed monitoring:** Parse fan RPM values from `sensors` output.
- **Historical data:** Store metrics in an array and render a simple line chart at the bottom of the dashboard.
- **Configurable thresholds:** Accept threshold values via a config file or environment variables.
- **Multiple refresh rates:** Allow the user to change the update interval (currently hardcoded to 1 second).

### UX Improvements
- **Persistent bar charts:** Implement the unused `buildBar` function to show RAM and CPU as visual bars.
- **Minimize to tray:** Not applicable for TUI, but could add a `--daemon` mode that logs to a file.
- **Theme support:** Allow users to pick color schemes (dark/light).
- **Status line:** Show uptime, hostname, or kernel version in the footer.

### Architecture Changes
- **Module splitting:** Break `index.ts` into separate modules (data collection, rendering, input handling) for testability.
- **Unit tests:** Add tests for `parseSensors`, `getMemoryInfo`, `getCpuUsage`, and color functions.
- **Configuration file:** Support a `.cpu-temp.json` config for thresholds and refresh interval.
- **Cross-platform support:** Currently Linux-only (`/proc` filesystem). Could add macOS/Windows fallbacks.
- **Web dashboard:** Create a companion HTTP server that exposes metrics via a web UI.

### Build Pipeline
- **esbuild integration:** Replace `tsc` with esbuild for faster builds (the project description mentions esbuild but the current scripts use `tsc`).
- **Docker support:** Provide a Dockerfile for containerized monitoring.
- **Systemd service:** Create a systemd unit file for persistent background monitoring.
