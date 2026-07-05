import { stdin, stdout } from 'node:process';
import { exec as execCb } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';

const exec = promisify(execCb);

const bold = (s: string) => `\x1b[1m${s}\x1b[0m`;
const dim = (s: string) => `\x1b[2m${s}\x1b[0m`;
const green = (s: string) => `\x1b[32m${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[0m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m${s}\x1b[0m`;

interface SystemInfo {
  tdieC: number | null;
  coolantC: number | null;
  ramTotalGB: number;
  ramUsedGB: number;
  ramPct: number;
  cpuPct: number;
}

function tempColor(tempC: number): (s: string) => string {
  if (tempC >= 90) return red;
  if (tempC >= 80) return yellow;
  return green;
}

function usageColor(pct: number): (s: string) => string {
  if (pct >= 90) return red;
  if (pct >= 70) return yellow;
  return green;
}

async function getSensorsOutput(): Promise<string> {
  try {
    const { stdout: out } = await exec('sensors 2>&1');
    return out;
  } catch {
    return '';
  }
}

function parseSensors(output: string): { tdieC: number | null; coolantC: number | null } {
  let tdieC: number | null = null;
  let coolantC: number | null = null;

  for (const line of output.split('\n')) {
    const tdieMatch = line.match(/Tdie:\s+([\+\-]?\d+\.\d+)°C/);
    if (tdieMatch) {
      const val = parseFloat(tdieMatch[1]);
      if (tdieC === null || val > tdieC) {
        tdieC = val;
      }
    }

    const coolantMatch = line.match(/Coolant temp:\s+([\+\-]?\d+\.\d+)°C/);
    if (coolantMatch) {
      coolantC = parseFloat(coolantMatch[1]);
    }
  }

  return { tdieC, coolantC };
}

function getMemoryInfo(): { totalGB: number; usedGB: number; pct: number } {
  const meminfo = readFileSync('/proc/meminfo', 'utf8');
  let memTotal = 0;
  let memAvailable = 0;

  for (const line of meminfo.split('\n')) {
    const totalMatch = line.match(/^MemTotal:\s+(\d+)\s+kB/);
    const availMatch = line.match(/^MemAvailable:\s+(\d+)\s+kB/);
    if (totalMatch) memTotal = parseInt(totalMatch[1], 10);
    if (availMatch) memAvailable = parseInt(availMatch[1], 10);
  }

  const totalGB = memTotal / (1024 * 1024);
  const usedGB = (memTotal - memAvailable) / (1024 * 1024);
  const pct = memTotal > 0 ? (usedGB / totalGB) * 100 : 0;

  return {
    totalGB: Math.round(totalGB * 100) / 100,
    usedGB: Math.round(usedGB * 100) / 100,
    pct: Math.round(pct * 10) / 10,
  };
}

let prevCpu: { idle: number; total: number } | null = null;

function getCpuUsage(): number {
  const cpuinfo = readFileSync('/proc/stat', 'utf8');
  const line = cpuinfo.split('\n').find((l) => l.startsWith('cpu '));
  if (!line) return 0;

  const fields = line.trim().split(/\s+/);
  const user = parseInt(fields[1], 10);
  const nice = parseInt(fields[2], 10);
  const system = parseInt(fields[3], 10);
  const idle = parseInt(fields[4], 10);
  const iowait = parseInt(fields[5], 10);
  const irq = parseInt(fields[6], 10) || 0;
  const softirq = parseInt(fields[7], 10) || 0;

  const total = user + nice + system + idle + iowait + irq + softirq;

  if (!prevCpu) {
    prevCpu = { idle, total };
    return 0;
  }

  const deltaIdle = idle - prevCpu.idle;
  const deltaTotal = total - prevCpu.total;

  prevCpu = { idle, total };

  if (deltaTotal === 0) return 0;
  return Math.round(((deltaTotal - deltaIdle) / deltaTotal) * 1000) / 10;
}

async function getSystemInfo(): Promise<SystemInfo> {
  const sensorsOut = await getSensorsOutput();
  const { tdieC, coolantC } = parseSensors(sensorsOut);
  const mem = getMemoryInfo();
  const cpuPct = getCpuUsage();

  return {
    tdieC,
    coolantC,
    ramTotalGB: mem.totalGB,
    ramUsedGB: mem.usedGB,
    ramPct: mem.pct,
    cpuPct,
  };
}

function buildBar(value: number, max: number, width: number, colorFn: (s: string) => string): string {
  const filled = Math.round((value / max) * width);
  const empty = width - filled;
  return colorFn('█'.repeat(filled)) + dim('░'.repeat(empty));
}

function renderFrame(info: SystemInfo | null, error: string | null) {
  stdout.write('\x1b[2J\x1b[H');

  stdout.write(`${bold(cyan('╔══════════════════════════════════════╗'))}\n`);
  stdout.write(`${bold(cyan('║          CPU Temp Monitor            ║'))}\n`);
  stdout.write(`${bold(cyan('╚══════════════════════════════════════╝'))}\n`);

  if (error) {
    stdout.write(`\n  ${red('Error: ' + error)}\n`);
    stdout.write(`\n  ${dim('Press Q to quit')}\n`);
    return;
  }

  if (!info) {
    stdout.write(`\n  ${dim('Fetching system info...')}\n`);
    stdout.write(`\n  ${dim('Press Q to quit')}\n`);
    return;
  }

 // Temps line: CPU Tdie | Coolant Temp
 function coolantColor(tempC: number): (s: string) => string {
  if (tempC >= 60) return red;
  if (tempC >= 45) return yellow;
  return green;
}

  const tdieStr = info.tdieC !== null
    ? bold(tempColor(info.tdieC)(info.tdieC.toFixed(1) + '°C'))
    : dim('N/A');
  const coolantStr = info.coolantC !== null
    ? bold(coolantColor(info.coolantC)(info.coolantC.toFixed(1) + '°C'))
    : dim('N/A');
  stdout.write(`\n  ${bold('CPU Tdie')}: ${tdieStr}   ${bold('Coolant')}: ${coolantStr}\n`);

  // Separator
  stdout.write(`  ${dim('─'.repeat(36))}\n`);

  // Usage line: RAM | CPU
  const ramColorFn = usageColor(info.ramPct);
  const cpuColorFn = usageColor(info.cpuPct);
  stdout.write(`  ${bold('RAM')}: ${bold(ramColorFn(info.ramUsedGB.toFixed(1) + ' GB / ' + info.ramTotalGB.toFixed(0) + ' GB'))} ${dim('(')}${bold(ramColorFn(info.ramPct.toFixed(1) + '%'))}${dim(')')}\n`);
  stdout.write(`  ${bold('CPU')}: ${bold(cpuColorFn(info.cpuPct.toFixed(1) + '%'))}\n`);

  // Footer
  stdout.write(`${dim('─'.repeat(38))}\n`);
  stdout.write(`  ${dim('Press Q to quit')}\n`);
}

async function* readKeys(): AsyncGenerator<string> {
  const queue: string[] = [];
  let resolveWaiting: ((v: string) => void) | null = null;

  function enqueue(key: string) {
    if (resolveWaiting) {
      const r = resolveWaiting;
      resolveWaiting = null;
      r(key);
    } else {
      queue.push(key);
    }
  }

  function getNext(): Promise<string> {
    if (queue.length > 0) return Promise.resolve(queue.shift()!);
    return new Promise((resolve) => { resolveWaiting = resolve; });
  }

  let escState = 0;

  try {
    stdin.setRawMode(true);
    stdin.resume();
  } catch {
    // Not a TTY — fall back to non-interactive exit
    process.exit(0);
  }

  stdin.on('data', (chunk: Buffer) => {
    const s = chunk.toString('utf8');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (escState === 2) {
        escState = 0;
        enqueue('\x1b[' + ch);
        continue;
      }
      if (escState === 1) {
        escState = ch === '[' ? 2 : 0;
        continue;
      }
      if (ch === '\x1b') {
        escState = 1;
        continue;
      }
      enqueue(ch);
    }
  });

  try {
    while (true) {
      yield await getNext();
    }
  } finally {
    stdin.setRawMode(false);
    stdin.pause();
  }
}

async function main() {
  let info: SystemInfo | null = null;
  let error: string | null = null;

  const keys = readKeys();

  // Fetch system info every second
  async function infoLoop() {
    while (true) {
      try {
        info = await getSystemInfo();
        error = null;
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
      renderFrame(info, error);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  infoLoop();
  renderFrame(null, null);

  const localCleanup = () => {
    try { stdin.setRawMode(false); } catch { /* not a tty */ }
    try { stdin.pause(); } catch { /* ignore */ }
  };

  for await (const key of keys) {
    if (key === 'q' || key === 'Q') {
      localCleanup();
      process.exit(0);
      return;
    }
  }
}

const cleanup = () => {
  try {
    stdin.setRawMode(false);
  } catch { /* not a tty */ }
  try {
    stdin.pause();
  } catch { /* ignore */ }
};

process.on('SIGINT', () => {
  cleanup();
  process.exit(0);
});

main().catch((err) => {
  cleanup();
  process.stderr.write(String(err) + '\n');
  process.exit(1);
});
