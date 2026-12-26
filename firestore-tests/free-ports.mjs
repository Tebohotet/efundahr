// Runs before the rules tests. When an earlier run was stopped with Ctrl+C, its emulators can keep running and hold the ports
// of firebase.test.json. This stops them. It looks only at those ports, and stops only Java and Node: that is what they are.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const { emulators } = JSON.parse(readFileSync(new URL('../firebase.test.json', import.meta.url), 'utf8'));
const ports = new Set(Object.values(emulators).flatMap((e) => [e?.port, e?.websocketPort]).filter(Boolean).map(String));
const run = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
};
const windows = process.platform === 'win32';

/** port → process number, of everything that listens on one of our ports. */
function holders() {
  const found = new Map();
  if (windows) {
    for (const line of run('netstat', ['-ano', '-p', 'TCP']).split('\n').concat(run('netstat', ['-ano', '-p', 'TCPv6']).split('\n'))) {
      const c = line.trim().split(/\s+/);
      const port = c[1]?.split(':').pop();
      // The state is a word that Windows translates, so look at the other side: a listener has port 0 there.
      if (c.length === 5 && ports.has(port) && c[2].endsWith(':0') && c[4] !== '0') found.set(port, c[4]);
    }
  } else {
    for (const port of ports) for (const pid of run('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN']).split('\n').filter(Boolean)) found.set(port, pid);
  }
  return found;
}
const nameOf = (pid) => (windows ? run('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']).split('","')[0].replace(/"/g, '') : run('ps', ['-p', pid, '-o', 'comm='])).trim().split('/').pop();

for (const [pid, port] of new Map([...holders()].map(([port, pid]) => [pid, port]))) {
  const name = nameOf(pid);
  if (!/^(java|node)(\.exe)?$/i.test(name)) {
    console.error(`Port ${port} is used by ${name || 'another program'} (${pid}). Close it, and run npm test again.`);
    process.exit(1);
  }
  console.log(`Stopping an emulator of an earlier test run (${name} ${pid}, port ${port}).`);
  if (windows) run('taskkill', ['/PID', pid, '/T', '/F']);
  else process.kill(Number(pid));
}
for (let i = 0; i < 20 && holders().size; i++) await new Promise((r) => setTimeout(r, 250));
