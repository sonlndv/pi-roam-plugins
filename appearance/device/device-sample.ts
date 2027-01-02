// Fixed OS probes only. No machine name, path or browser data enters the command.
import type { MachineHost } from '@earendil-works/pi-roam/v1/server/environments';
import type { Context } from '@earendil-works/pi-roam/v1';
import type { Reading } from './contract.ts';

const query = `export PATH=/usr/bin:/bin:/usr/sbin:/sbin LC_ALL=C
os=$(uname -s) || exit 1
echo "$os"
case "$os" in
 Linux)
   head -n 1 /proc/stat
   grep -E '^Mem(Total|Available):' /proc/meminfo
   sleep 0.35
   head -n 1 /proc/stat ;;
 Darwin)
   top -l 2 -s 1 -n 0 | grep '^CPU usage:'
   printf 'MEM '; sysctl -n hw.memsize
   vm_stat ;;
 *) exit 0 ;;
esac
df -Pk . | awk 'NR==2 {for(i=5;i<=NF;i++) if($i ~ /^[0-9]+%$/){print "DISK",$(i-3),$(i-1);exit}}'`;

export async function probe(host: MachineHost, ctx: Context) {
  if (host.platform !== 'posix') return '';
  let stdout = '';
  const result = await host.env.exec(
    ['/bin/sh', '-c', query],
    {
      cwd: host.home,
      timeout: 5,
      onOutput(text, _ctx, info) {
        if (info.stream === 'stdout' && stdout.length <= 8192) stdout += text.slice(0, 8193);
      },
    },
    ctx,
  );
  return result.ok && result.value.exitCode === 0 && stdout.length <= 8192 ? stdout : '';
}

function linuxCpu(raw: string) {
  const rows = [...raw.matchAll(/^cpu[ \t]+([\d \t]+)$/gm)].map((m) =>
    m[1].trim().split(/\s+/).slice(0, 8).map(Number),
  );
  if (rows.length !== 2 || rows.some((row) => row.length < 8)) return NaN;
  const delta = rows[1].map((n, i) => n - rows[0][i]);
  if (delta.some((n) => n < 0)) return NaN;
  const total = delta.reduce((a, b) => a + b, 0);
  return (100 * (total - delta[3] - delta[4])) / total;
}

function darwinCpu(raw: string) {
  // top's first interval is since boot; only use the second.
  const lines = [...raw.matchAll(/^CPU usage:.*?([\d.]+)% idle/gm)];
  return 100 - Number(lines[1]?.[1]);
}

export function parseUsage(raw: string): Reading | null {
  const linux = raw.startsWith('Linux\n');
  if (!linux && !raw.startsWith('Darwin\n')) return null;
  const get = (re: RegExp) => Number(re.exec(raw)?.[1]);
  const cpu = linux ? linuxCpu(raw) : darwinCpu(raw);
  const memory = linux ? get(/^MemTotal:\s+(\d+) kB/m) * 1024 : get(/^MEM (\d+)$/m);
  const used = linux
    ? memory - get(/^MemAvailable:\s+(\d+) kB/m) * 1024
    : get(/page size of (\d+) bytes/) *
      (get(/^Pages active:\s+(\d+)/m) +
        get(/^Pages wired down:\s+(\d+)/m) +
        get(/^Pages occupied by compressor:\s+(\d+)/m));
  const df = /^DISK (\d+) (\d+)$/m.exec(raw);
  const disk = Number(df?.[1]) * 1024,
    free = Number(df?.[2]) * 1024;
  const pair = (part: number, total: number) =>
    Number.isSafeInteger(total) && total > 0 && Number.isSafeInteger(part) && part >= 0 && part <= total;
  return {
    cpu: cpu >= 0 && cpu <= 100 ? Math.round(cpu * 10) / 10 : null,
    used: pair(used, memory) ? used : null,
    memory: pair(used, memory) ? memory : null,
    free: pair(free, disk) ? free : null,
    disk: pair(free, disk) ? disk : null,
  };
}

// Access can change during connection establishment and while taking a sample.
export async function sampleWithAccess(
  allowed: () => Promise<boolean>,
  reach: () => Promise<(() => Promise<string>) | undefined>,
): Promise<Reading | null> {
  if (!(await allowed())) return null;
  const run = await reach();
  if (!run || !(await allowed())) return null;
  const sample = parseUsage(await run());
  return (await allowed()) ? sample : null;
}
