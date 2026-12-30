#!/usr/bin/env node
const { spawn, execSync } = require('child_process');
const path = require('path');

const PORT = process.env.PORT || '8000';
const root = path.join(__dirname, '..');

function killPort(port) {
  try {
    if (process.platform === 'win32') {
      const out = execSync('netstat -ano -p tcp', { encoding: 'utf8' });
      const pids = new Set();
      const portRe = new RegExp(`:${port}\\s+\\S+\\s+LISTENING\\s+(\\d+)`);
      out.split(/\r?\n/).forEach((line) => {
        const m = line.trim().match(portRe);
        if (m && m[1] !== '0') pids.add(m[1]);
      });
      pids.forEach((pid) => {
        try { execSync(`taskkill /PID ${pid} /F`); } catch { /* ignore */ }
      });
    } else {
      execSync(`lsof -ti:${port} | xargs kill -9 2>/dev/null || true`, { shell: true });
    }
  } catch { /* port free */ }
}

killPort(PORT);
const child = spawn(process.execPath, ['server/index.js'], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, PORT: String(PORT) },
});
child.on('exit', (code) => process.exit(code ?? 0));