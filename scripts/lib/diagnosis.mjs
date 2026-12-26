import { execFile } from 'node:child_process';
import { mkdtemp, open, rm } from 'node:fs/promises';
import { cpus, freemem, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

// What can be found out about a check that did not get done in time: what the page and its
// workers are doing, and whether the computer itself has become slow.

const patience = 15000; // ms for a single answer, as whatever is asked may hang
const processPatience = 60000; // ms for the list of the processes, which is slow at the best of times
const sampleTime = 1500; // ms for which the threads and the processes are watched

export async function within(promise, ms = patience) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer within ${ms / 1000} s`)), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

// A line of the report, whatever happens to the question.
const line = async (label, answer) => `${label}: ${await answer().catch((error) => `unknown (${error.message.split('\n')[0]})`)}`;
const megabytes = (bytes) => `${Math.round(bytes / 2 ** 20)} MB`;
const percent = (share) => `${Math.round(100 * share)} %`;

// ms for a fixed calculation, which tells how much of the processor is left for a program.
function calculate() {
  const start = performance.now();
  let value = 1;
  for (let step = 0; step < 2e7; step++) value = (value * 48271) % 2147483647;
  return value && performance.now() - start;
}

// ms until a file of 1 MB is on the disk.
async function write() {
  const directory = await mkdtemp(join(tmpdir(), 'fractal-disk-'));
  try {
    const start = performance.now();
    const file = await open(join(directory, 'file'), 'w');
    try {
      await file.write(Buffer.alloc(2 ** 20, 1));
      await file.sync();
    } finally {
      await file.close();
    }
    return performance.now() - start;
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

// How fast the computer is: before the checks begin, for comparison, and when one has stalled.
export const measureSpeed = async () => ({ calculation: calculate(), disk: await within(write()).catch(() => undefined) });

const compare = (now, before) => `${now === undefined ? 'no answer' : `${Math.round(now)} ms`}, before the checks ${before === undefined ? 'unknown' : `${Math.round(before)} ms`}`;

async function describeMachine(before) {
  const busy = () => cpus().reduce((sum, { times: { idle, ...others } }) => {
    const used = Object.values(others).reduce((a, b) => a + b, 0);
    return { used: sum.used + used, all: sum.all + used + idle };
  }, { used: 0, all: 0 });
  const start = busy();
  await sleep(sampleTime);
  const end = busy(), now = await measureSpeed();
  return `${cpus().length} processors, ${percent((end.used - start.used) / (end.all - start.all || 1))} busy; ${megabytes(freemem())} of ${megabytes(totalmem())} free; `
    + `a calculation takes ${compare(now.calculation, before.calculation)}; writing to the disk takes ${compare(now.disk, before.disk)}`;
}

// The processes that use the processor or the memory most, and all large ones of the browser with
// the id `own`. Only Windows is asked.
const processScript = `
$ErrorActionPreference = 'Stop'
function Read-Times {
  $times = @{}
  Get-CimInstance Win32_Process -Property ProcessId, KernelModeTime, UserModeTime | ForEach-Object { $times[$_.ProcessId] = $_.KernelModeTime + $_.UserModeTime }
  $times
}
# The first question takes long, so it is not one of the two that are compared.
$processes = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CommandLine, PrivatePageCount
$before = Read-Times
$clock = [Diagnostics.Stopwatch]::StartNew()
Start-Sleep -Milliseconds ${sampleTime}
$after = Read-Times
$time = $clock.Elapsed.Ticks
$processes | Where-Object { $_.ProcessId -and $before.ContainsKey($_.ProcessId) -and $after.ContainsKey($_.ProcessId) } | ForEach-Object {
  $kind = if ($_.CommandLine -match '--type=([a-z-]+)') { $matches[1] } else { '' }
  [pscustomobject]@{ id = $_.ProcessId; parent = $_.ParentProcessId; name = $_.Name; kind = $kind; cores = ($after[$_.ProcessId] - $before[$_.ProcessId]) / $time; bytes = $_.PrivatePageCount }
} | ConvertTo-Json -Compress
`;

async function describeProcesses(own) {
  if (process.platform !== 'win32') throw new Error('only known on Windows');
  const encoded = Buffer.from(processScript, 'utf16le').toString('base64');
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    timeout: processPatience, windowsHide: true, maxBuffer: 2 ** 24,
  }).catch(({ killed, code }) => {
    // The message of the error is the whole script.
    throw new Error(killed ? `no answer within ${processPatience / 1000} s` : `PowerShell has ended with the code ${code}`);
  });
  const processes = [JSON.parse(stdout)].flat();
  const most = (key) => [...processes].sort((a, b) => b[key] - a[key]).slice(0, 5);
  const isOwn = ({ id, parent }) => own !== undefined && (id === own || parent === own);
  return [...new Set([...processes.filter((each) => isOwn(each) && each.bytes > 2 ** 26), ...most('cores'), ...most('bytes')])]
    .map((each) => `${isOwn(each) ? 'its own ' : ''}${each.name}${each.kind && ` ${each.kind}`} ${each.cores.toFixed(1)} cores ${megabytes(each.bytes)}`).join(', ');
}

// What the page shows, and whether it still draws.
const describePage = async (page) => {
  const start = performance.now();
  const { frames, ...facts } = await within(page.evaluate(async (time) => {
    let frames = 0, going = true;
    const count = () => {
      frames++;
      if (going) requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    await new Promise((resolve) => { setTimeout(resolve, time); });
    going = false;
    return {
      frames, exhibit: document.querySelector('#diagram-name')?.textContent, state: document.querySelector('#stage')?.dataset.state,
      visible: document.visibilityState, hash: location.hash.slice(0, 160),
    };
  }, 1000));
  return `${JSON.stringify(facts)}, ${frames} frames in 1 s, answered after ${Math.round(performance.now() - start - 1000)} ms`;
};

// Where a thread spends its time. `idle` is the share in which it has nothing to do.
export function summarize({ nodes, samples = [], timeDeltas = [] }) {
  const names = new Map(nodes.map(({ id, callFrame: { functionName, url, lineNumber } }) =>
    [id, functionName.startsWith('(') ? functionName : `${functionName || 'anonymous'}@${url.startsWith('data:') || url.startsWith('blob:') ? 'worker' : url.split('/').at(-1)}:${lineNumber + 1}`]));
  const times = new Map();
  let all = 0;
  samples.forEach((id, index) => {
    const time = Math.max(0, timeDeltas[index] ?? 0), name = names.get(id);
    times.set(name, (times.get(name) ?? 0) + time);
    all += time;
  });
  const share = (time = 0) => percent(time / (all || 1));
  const busiest = [...times].filter(([name]) => name !== '(idle)').sort((a, b) => b[1] - a[1]).slice(0, 4);
  return [`idle ${share(times.get('(idle)'))}`, ...busiest.map(([name, time]) => `${name} ${share(time)}`)].join(', ');
}

async function describeThread(page, sessionId) {
  const ask = (method, params) => within(page.cdp(method, params, sessionId));
  await ask('Profiler.enable');
  await ask('Profiler.start');
  await sleep(sampleTime);
  const { profile } = await ask('Profiler.stop'), { usedSize } = await ask('Runtime.getHeapUsage');
  return `${summarize(profile)}; ${megabytes(usedSize)} of objects`;
}

// The page's own thread and its workers.
async function describeThreads(page) {
  const threads = [['page thread']];
  let unknown;
  const notice = (method, { sessionId, targetInfo } = {}) => {
    if (method === 'Target.attachedToTarget' && targetInfo.type === 'worker') threads.push([`worker ${threads.length}`, sessionId]);
  };
  page.listeners.add(notice);
  try {
    await within(page.cdp('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true })).catch((error) => { unknown = error.message; });
    await sleep(300);
  } finally {
    page.listeners.delete(notice);
  }
  const lines = await Promise.all(threads.map(([label, sessionId]) => line(label, () => describeThread(page, sessionId))));
  if (threads.length === 1) lines.push(`workers: ${unknown ? `unknown (${unknown})` : 'none'}`);
  return lines;
}

export async function describeChrome(page) {
  if (!page) return ['There is no Chrome'];
  if (page.exitCode() !== undefined) return [`Chrome has ended with the code ${page.exitCode()}`];
  return [await line('page', () => describePage(page)), ...await describeThreads(page)];
}

// The report as lines. `before` is what measureSpeed() has told before the checks. The page is
// asked first, because the questions about the computer keep it busy, too.
export async function diagnose(page, before) {
  return [...await describeChrome(page), await line('computer', () => describeMachine(before)), await line('processes', () => describeProcesses(page?.processId))];
}
