#!/usr/bin/env node
// Runs a rendered acceptance command under a private virtual Wayland
// compositor. The player renders into an off-screen framebuffer, so nothing
// appears on the workstation desktop; the command still writes its own frames.
//
//   node scripts/with-private-compositor.mjs node scripts/unity-validate.mjs world
//
// kwin_wayland --virtual supplies a private WAYLAND_DISPLAY and Xwayland is not
// started, so a Unity player selects its Wayland backend on that socket.
import {spawn} from 'node:child_process';
import {mkdtempSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';

const [command, ...args] = process.argv.slice(2);
if (!command || command.startsWith('-')) {
  throw Error('usage: node scripts/with-private-compositor.mjs <command> [args...]');
}
const runtime = mkdtempSync(join(tmpdir(), 'aetheria-compositor-'));
const socket = 'aetheria-private-' + randomBytes(3).toString('hex');
const env = {...process.env, XDG_RUNTIME_DIR: runtime};
const compositor = spawn('kwin_wayland',
  ['--virtual', '--socket', socket, '--width', '1280', '--height', '720'],
  {env, stdio: 'ignore'});

const stop = () => {
  if (compositor.exitCode === null && !compositor.killed) compositor.kill('SIGTERM');
  rmSync(runtime, {recursive: true, force: true});
};
process.once('SIGINT', () => { stop(); process.exit(130); });
process.once('SIGTERM', () => { stop(); process.exit(143); });

const childEnv = {...env, WAYLAND_DISPLAY: socket};
delete childEnv.DISPLAY;
delete childEnv.XAUTHORITY;

async function waitForSocket() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (existsSync(join(runtime, socket))) return;
    if (compositor.exitCode !== null) throw Error('the private compositor exited before its socket was ready');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error('the private compositor socket did not become ready');
}

try {
  await waitForSocket();
  const child = spawn(command, args, {env: childEnv, stdio: 'inherit'});
  const code = await new Promise(resolve => {
    child.once('error', () => resolve(127));
    child.once('close', exitCode => resolve(exitCode ?? 1));
  });
  process.exitCode = code;
} finally {
  stop();
}
