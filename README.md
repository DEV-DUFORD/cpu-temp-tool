# CPU Temp Monitor

A lightweight, real-time interactive terminal dashboard for monitoring AMD CPU temperatures (Tdie and Coolant), RAM usage, and CPU usage percentage. Built with pure Node.js — no third-party dependencies.

## Features

- Real-time TUI dashboard with color-coded metrics
- AMD CPU temperature monitoring (Tdie and Coolant via lm-sensors)
- RAM usage display (used / total with percentage)
- CPU usage percentage (delta-based calculation)
- ANSI color-coded thresholds for quick visual assessment
- Box-drawing characters for clean layout
- Zero third-party dependencies — pure Node.js built-ins
- TypeScript source, compiled via esbuild-compatible toolchain
- Fast refresh rate (1-second intervals)
- Graceful exit on `Q` key or `SIGINT` (Ctrl+C)

## Requirements

- **Node.js** 20+ (ESM support required)
- **lm-sensors** (`sensors` command from the `lm-sensors` package)
- **AMD CPU** with a compatible sensor (e.g., Ryzen with Wraith cooler or AIO)
- A terminal emulator that supports ANSI escape codes

### Installing lm-sensors

```bash
# Debian / Ubuntu
sudo apt install lm-sensors

# Arch Linux
sudo pacman -S lm_sensors

# Then detect sensors
sudo sensors-detect
```

## Installation

```bash
git clone <repository-url>
cd cpu-temp-tool
npm install
```

## Usage

### Development (hot-reload via tsx)

```bash
npm run start
```

### Production (compiled JavaScript)

```bash
npm run build
npm run start:prod
```

### As an installed binary

After `npm install` the `cpu-temp` binary is available in `node_modules/.bin/` or globally if linked:

```bash
npm link
cpu-temp
```

The tool is purely interactive — no CLI arguments are accepted. Press `Q` or `Ctrl+C` to exit at any time.

## How It Works

The monitor gathers data from three system sources every second:

| Metric          | Source                | Method                                              |
|-----------------|-----------------------|-----------------------------------------------------|
| CPU Tdie        | `sensors` command     | Parses output for `Tdie:` line, takes highest value |
| Coolant Temp    | `sensors` command     | Parses output for `Coolant temp:` line              |
| RAM Usage       | `/proc/meminfo`       | Reads `MemTotal` and `MemAvailable` (in kB)         |
| CPU Usage       | `/proc/stat`          | Delta-based calculation between two consecutive reads|

All data is collected asynchronously and rendered into a single terminal frame using ANSI escape codes. The screen is cleared and redrawn each cycle for a flicker-free experience.

## Color Thresholds

Values are color-coded to indicate severity:

| Metric        | Green (Normal)         | Yellow (Warning)        | Red (Critical)          |
|---------------|------------------------|-------------------------|-------------------------|
| CPU Tdie      | < 80°C                | 80°C -- 89°C            | >= 90°C                 |
| Coolant Temp  | < 45°C                | 45°C -- 59°C            | >= 60°C                 |
| RAM Usage     | < 70%                 | 70% -- 89%              | >= 90%                  |
| CPU Usage     | < 70%                 | 70% -- 89%              | >= 90%                  |

## License

ISC
