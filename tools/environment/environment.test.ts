import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { bwrapArgs, dockerConfigProxies, folder, image, lockHash, proxyArgs, selectBackend } from './cli.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const absent = { hostReady: false, dockerReady: false, canInstall: false, forceContainer: false, forceHost: false };
const scratch = mkdtempSync(path.join(tmpdir(), 'tdcc-env-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function tool(dir: string, name: string, body: string) {
  writeFileSync(path.join(dir, name), `#!/bin/sh\n${body}\n`);
  chmodSync(path.join(dir, name), 0o755);
}
/** Stand-ins for the CI toolchain that behave like the real tools on doctor.sh's probes; FAKE_* variables break one. */
const fakes = mkdtempSync(path.join(scratch, 'bin-'));
const compiler = (version: string) => `if [ "$1" = --version ]; then echo "${version}"; exit 0; fi
out=; src=
while [ $# -gt 0 ]; do case "$1" in -o) out=$2; shift;; *.c) src=$1;; esac; shift; done
body='exit 0'
case "$src" in *overflow.c) [ -n "$FAKE_ASAN_MISS" ] || body='echo "ERROR: AddressSanitizer: heap-buffer-overflow" >&2; exit 1';; esac
printf '#!/bin/sh\\n%s\\n' "$body" > "$out"; chmod +x "$out"`;
tool(fakes, 'gcc', compiler('${FAKE_GCC_VERSION:-gcc (Ubuntu 13.3.0-6ubuntu2) 13.3.0}'));
tool(fakes, 'gcc-14', compiler('gcc-14 (Ubuntu 14.2.0-4ubuntu2~24.04) 14.2.0'));
tool(fakes, 'clang-22', compiler('Ubuntu clang version 22.1.8'));
// FAKE_GDB_ASLR / FAKE_LLDB_ASLR: personality() is blocked, so lldb launches only with disable-aslr turned off.
tool(fakes, 'lldb-22', `[ "$1" = --version ] && { echo "lldb version 22.1.8"; exit 0; }
[ -n "$FAKE_LLDB_BROKEN" ] && { echo "error: process launch failed"; exit 1; }
case "$*" in *"target.disable-aslr false"*) ;; *) [ -n "$FAKE_GDB_ASLR$FAKE_LLDB_ASLR" ] && { echo "error: personality set failed: Operation not permitted"; exit 1; };; esac
echo "stop reason = breakpoint 1.1"`);
tool(fakes, 'gdb', `[ "$1" = --version ] && { echo "GNU gdb (Ubuntu 15.0.50.20240403-0ubuntu1) 15.0.50.20240403-git"; exit 0; }
case "$*" in *python*) [ -n "$FAKE_GDB_NO_PYTHON" ] && { echo "Python scripting is not supported in this copy of GDB."; exit 1; }; echo tdcc-42;;
*) [ -n "$FAKE_GDB_ASLR" ] && echo "warning: Error disabling address space randomization: Operation not permitted"; [ -n "$FAKE_GDB_NO_STOP" ] || echo "Breakpoint 1, main () at ok.c:1";; esac`);
tool(fakes, 'valgrind', `[ "$1" = --version ] && { echo valgrind-3.22.0; exit 0; }
for last; do :; done
case "$last" in */leak) [ -n "$FAKE_VALGRIND_MISS" ] && exit 0; echo "definitely lost: 64 bytes in 1 blocks"; exit 99;; esac
echo "ERROR SUMMARY: 0 errors from 0 contexts"`);
tool(fakes, 'node', 'echo "${FAKE_NODE:-v22.22.2}"');
for (const name of ['make', 'llvm-symbolizer-22', 'ffmpeg', 'python3']) tool(fakes, name, 'exit 0');
const doctor = (env: NodeJS.ProcessEnv = {}) => spawnSync('/bin/bash', [path.join(here, 'doctor.sh')], {
  encoding: 'utf8', env: { ...process.env, GCC: '', CLANG22: '', LLDB22: '', ...env, PATH: `${fakes}:${process.env.PATH}` },
});

describe('portable environment setup', () => {
  it('uses Docker when system installation is unavailable, and reuses a ready host', () => {
    expect(selectBackend({ ...absent, dockerReady: true })).toBe('container');
    expect(selectBackend({ ...absent, dockerReady: true, hostReady: true })).toBe('host');
    expect(selectBackend({ ...absent, canInstall: true })).toBe('host');
  });
  it('reports the missing capabilities, telling a missing docker from an unreachable daemon', () => {
    expect(() => selectBackend(absent)).toThrow(/No docker executable on PATH/);
    expect(() => selectBackend({ ...absent, dockerCli: 'found', dockerError: 'permission denied while trying to connect to the Docker daemon socket' }))
      .toThrow(/Docker CLI found, but no daemon is reachable from this account \(docker info: permission denied while trying/);
    expect(() => selectBackend({ ...absent, hostReady: true, forceContainer: true })).toThrow(/no usable Docker/);
  });
  it('names why the host toolchain was ruled out', () => {
    expect(() => selectBackend({ ...absent, hostError: 'Node v20.19.0 is older than 22, which CI runs.' }))
      .toThrow(/No compatible host toolchain and no usable Docker\. Host toolchain: Node v20\.19\.0 is older than 22, which CI runs\. No docker/);
    expect(() => selectBackend({ ...absent, hostError: 'x', forceContainer: true })).not.toThrow(/Host toolchain/);
  });
  it('doctor without a saved backend, a matching host or Docker reports the host check that failed', () => {
    const bin = mkdtempSync(path.join(scratch, 'nodocker-'));
    tool(bin, 'docker', '[ "$1" = --version ] && { echo "Docker version 29.0.0"; exit 0; }; echo "Cannot connect to the Docker daemon" >&2; exit 1');
    const r = spawnSync(process.execPath, [path.join(here, 'cli.mjs'), 'doctor'], {
      encoding: 'utf8', env: { ...process.env, GCC: '', CLANG22: '', LLDB22: '', FAKE_GCC_VERSION: 'gcc (Debian 14.2.0-19) 14.2.0',
        PATH: `${bin}:${fakes}:${process.env.PATH}`, TDCC_ENVIRONMENT_CACHE: path.join(bin, 'environment') },
    });
    expect(r.stderr).toContain('Host toolchain: Missing or incompatible gcc (expected ^gcc.* 13');
    expect(r.stderr).toContain('Docker CLI found, but no daemon is reachable');
    expect(r.status).toBe(1);
  });
  it('honours an explicit host/container choice', () => {
    expect(selectBackend({ ...absent, hostReady: true, dockerReady: true, forceContainer: true })).toBe('container');
    expect(selectBackend({ ...absent, dockerReady: true, forceHost: true })).toBe('host');
  });
  it('prefers the toolchain folder to Docker, but not to a ready host or an explicit choice', () => {
    expect(selectBackend({ ...absent, folderReady: true, dockerReady: true })).toBe('folder');
    expect(selectBackend({ ...absent, folderReady: true, hostReady: true })).toBe('host');
    expect(selectBackend({ ...absent, folderReady: true, dockerReady: true, forceContainer: true })).toBe('container');
    expect(selectBackend({ ...absent, folderReady: true, hostReady: true, forceFolder: true })).toBe('folder');
    expect(() => selectBackend({ ...absent, dockerReady: true, forceFolder: true, folderError: 'no bwrap' })).toThrow(/user namespaces: no bwrap/);
  });
  it('runs in the folder with a read-only root, a clean environment and the checkout at its real path', () => {
    const args = bwrapArgs('/r', '/s', { gitDir: '/main/.git', exists: () => false, environment: { CI: '1', GH_TOKEN: 'secret' } });
    const text = args.join(' ');
    expect(text).toContain('--clearenv');
    expect(text).toContain('--setenv CI 1');
    expect(text).not.toContain('secret');
    expect(text).toContain('--bind /s /tmp');
    // bwrap creates the mount points in the root, so it can turn read-only only after the last bind.
    expect(args.indexOf('--remount-ro')).toBeGreaterThan(args.lastIndexOf('--bind'));
    expect(text).toContain('--bind /main/.git /main/.git');
  });
  it('forwards only the proxy variables the Docker config does not already give, and never switches networks', () => {
    expect(proxyArgs({}, '-e')).toEqual([]);
    expect(proxyArgs({ HTTPS_PROXY: 'http://proxy.internal:3128', no_proxy: 'localhost' }, '--build-arg'))
      .toEqual(['--build-arg', 'HTTPS_PROXY=http://proxy.internal:3128', '--build-arg', 'no_proxy=localhost']);
    expect(proxyArgs({ http_proxy: 'http://127.0.0.1:8080' }, '-e')).toEqual(['-e', 'http_proxy=http://127.0.0.1:8080']);
    expect(proxyArgs({ HTTPS_PROXY: 'http://a:1', https_proxy: 'http://a:1', NO_PROXY: 'x' }, '-e', { httpsProxy: 'http://a:1' }))
      .toEqual(['-e', 'NO_PROXY=x']);
    const config = mkdtempSync(path.join(scratch, 'docker-config-'));
    writeFileSync(path.join(config, 'config.json'), JSON.stringify({ proxies: { default: { httpsProxy: 'http://p:3128' } } }));
    expect(dockerConfigProxies(config)).toEqual({ httpsProxy: 'http://p:3128' });
    expect(dockerConfigProxies(path.join(config, 'absent'))).toEqual({});
  });
  it('setup with Docker installed but not running says so and writes a blocked status file', () => {
    const bin = mkdtempSync(path.join(scratch, 'docker-'));
    tool(bin, 'docker', '[ "$1" = --version ] && { echo "Docker version 29.0.0"; exit 0; }; echo "permission denied while trying to connect to the Docker daemon socket" >&2; exit 0'); // docker info --format exits 0 without a daemon
    const cache = path.join(bin, 'environment');
    const r = spawnSync(process.execPath, [path.join(here, 'cli.mjs'), 'setup', '--container'], {
      encoding: 'utf8', env: { ...process.env, PATH: bin, TDCC_ENVIRONMENT_CACHE: cache },
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Docker CLI found, but no daemon is reachable from this account (docker info: permission denied while trying');
    expect(readFileSync(path.join(cache, 'status.txt'), 'utf8')).toMatch(/^native: unavailable\nreason: .*no daemon.*\nstate: blocked\n$/m);
  });
  const cli = (cache: string, bin: string, ...argv: string[]) => spawnSync(process.execPath, [path.join(here, 'cli.mjs'), ...argv], {
    encoding: 'utf8', env: { ...process.env, PATH: bin, TDCC_ENVIRONMENT_CACHE: cache },
  });
  const prepared = (lines: string) => {
    const dir = mkdtempSync(path.join(scratch, 'prepared-'));
    writeFileSync(path.join(dir, 'status.txt'), lines);
    tool(dir, 'docker', 'echo "$*" >> "${0%/*}/docker.log"; echo "Error response from daemon: No such image: $3" >&2; exit 1');
    return dir;
  };
  it('doctor and env preserve socket-denial errors without claiming that the image is missing', () => {
    for (const action of ['doctor', 'run']) {
      const dir = prepared(`backend: container\nimage: ${image}\nnative: ready\nstate: ready\n`);
      tool(dir, 'docker', 'echo "$*" >> "${0%/*}/docker.log"; echo "permission denied while trying to connect to the Docker daemon socket: connect: operation not permitted" >&2; exit 1');
      const r = cli(dir, dir, action, ...(action === 'run' ? ['true'] : []));
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('connect: operation not permitted');
      expect(r.stderr).toContain('Image presence is unknown');
      expect(r.stderr).not.toContain('is missing');
      expect(readFileSync(path.join(dir, 'docker.log'), 'utf8')).not.toMatch(/build|pull|run|load/);
    }
  });
  it('maintenance does not try to restore an archive when Docker inspection is denied', () => {
    const dir = prepared(`backend: container\nimage: ${image}\nnative: ready\nnpm: ready ${lockHash}\nstate: ready\n`);
    const archive = path.join(dir, 'image.tar');
    const contents = 'prepared image archive fixture';
    writeFileSync(archive, contents);
    writeFileSync(`${archive}.sha256`, `${createHash('sha256').update(contents).digest('hex')}  ${archive}\n`);
    tool(dir, 'docker', 'echo "$*" >> "${0%/*}/docker.log"; echo "dial unix /var/run/docker.sock: connect: operation not permitted" >&2; exit 1');
    const r = spawnSync('/bin/bash', [path.join(here, 'cloud-maintain.sh')], {
      encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TDCC_ENVIRONMENT_CACHE: dir },
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('connect: operation not permitted');
    expect(r.stderr).not.toContain('is missing');
    expect(r.stderr).not.toContain('Rerun the environment');
    expect(readFileSync(path.join(dir, 'docker.log'), 'utf8')).not.toMatch(/load|build|pull/);
  });
  it('keeps generic Docker inspection failures distinct from explicit image absence', () => {
    const dir = prepared(`backend: container\nimage: ${image}\nnative: ready\nstate: ready\n`);
    tool(dir, 'docker', 'echo "Error response from daemon: client API version is too new" >&2; exit 1');
    const r = cli(dir, dir, 'doctor');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('client API version is too new');
    expect(r.stderr).toContain('Image presence is unknown');
    expect(r.stderr).not.toContain('is missing');
  });
  it('doctor and env use the backend setup saved instead of probing again', () => {
    const dir = prepared('backend: container\nimage: tdcc-dev:0000000000000000\nnative: ready\nstate: ready\n');
    const r = cli(dir, dir, 'doctor');
    expect(r.stderr).toContain('setup prepared tdcc-dev:0000000000000000, but the Dockerfile, installer or Playwright version now give');
    expect(existsSync(path.join(dir, 'docker.log'))).toBe(false); // no docker --version or docker info
    const missing = prepared(`backend: container\nimage: ${image}\nnative: ready\nstate: ready\n`);
    const m = cli(missing, missing, 'run', 'true');
    expect(m.stderr).toContain(`The prepared image ${image} is missing. Run npm run setup`);
    expect(readFileSync(path.join(missing, 'docker.log'), 'utf8')).toBe(`image inspect ${image}\n`);
  });
  it('a prepared folder that a command sandbox blocks asks for expanded permissions, not a rebuild', () => {
    const dir = prepared(`backend: folder\nfolder: ${folder}\nnative: ready\nnpm: ready ${lockHash}\nstate: ready\n`);
    mkdirSync(path.join(dir, folder));
    tool(dir, 'bwrap', 'echo "bwrap: setting up uid map: Read-only file system" >&2; exit 1'); // seen in Codex, 2026-12-31
    const r = cli(dir, dir, 'run', 'true');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('setting up uid map: Read-only file system');
    expect(r.stderr).toContain("don't rebuild it");
    expect(r.stderr).toContain('expanded permissions');
    const m = spawnSync('/bin/bash', [path.join(here, 'cloud-maintain.sh')], {
      encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TDCC_ENVIRONMENT_CACHE: dir },
    });
    expect(m.status).toBe(1);
    expect(m.stderr).toContain('rerun this check with them');
    expect(existsSync(path.join(dir, 'docker.log'))).toBe(false);
  });
  it('a failed folder build gives the real error as the reason, not the warnings apt prints on every build', () => {
    const dir = mkdtempSync(path.join(scratch, 'build-'));
    tool(dir, 'bwrap', 'exit 0');
    tool(dir, 'curl', 'echo "W: chown to root:adm of file /var/log/apt/term.log failed - OpenLog (22: Invalid argument)"; echo "curl: (23) No space left on device" >&2; exit 23');
    expect(cli(dir, `${dir}:${process.env.PATH}`, 'setup', '--folder').status).toBe(1);
    const status = readFileSync(path.join(dir, 'status.txt'), 'utf8');
    expect(status).toContain('reason: Building the toolchain folder failed: curl: (23) No space left on device (log:');
    expect(existsSync(path.join(dir, `${folder}.partial`))).toBe(false);
  });
  it('doctor and env never build a missing or outdated folder', () => {
    const missing = prepared(`backend: folder\nfolder: ${folder}\nnative: ready\nstate: ready\n`);
    tool(missing, 'bwrap', 'exit 0');
    expect(cli(missing, missing, 'doctor').stderr).toMatch(/prepared toolchain folder \S+ is missing\. Run npm run setup/);
    const old = prepared('backend: folder\nfolder: ubuntu-0000000000000000\nnative: ready\nstate: ready\n');
    expect(cli(old, old, 'doctor').stderr).toContain(`setup prepared ubuntu-0000000000000000, but tools/environment or the Playwright version now give ${folder}`);
  });
  it('cloud-maintain.sh only checks: a missing image fails it and nothing is built', () => {
    const dir = prepared(`backend: container\nimage: ${image}\nnative: ready\nnpm: ready ${lockHash}\nstate: ready\n`);
    const r = spawnSync('/bin/bash', [path.join(here, 'cloud-maintain.sh')], {
      encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TDCC_ENVIRONMENT_CACHE: dir },
    });
    expect(r.stderr).toContain(`The prepared image ${image} is missing and there is no ${dir}/image.tar.`);
    expect(r.status).toBe(1);
    expect(readFileSync(path.join(dir, 'docker.log'), 'utf8')).not.toMatch(/build|pull/);
    const none = spawnSync('/bin/bash', [path.join(here, 'cloud-maintain.sh')], {
      encoding: 'utf8', env: { ...process.env, TDCC_ENVIRONMENT_CACHE: path.join(dir, 'absent') },
    });
    expect(none.stderr).toContain('this environment was never set up');
    expect(none.status).toBe(1);
  });
  it('cloud-setup.sh and cloud-maintain.sh give npm the repo cache, never $HOME/.npm', () => {
    const dir = mkdtempSync(path.join(scratch, 'npm-cache-'));
    // `npm run setup` fails (no toolchain), every other npm call logs the cache it was given.
    tool(dir, 'npm', 'if [ "$1 $2" = "run setup" ]; then exit 1; fi; echo "$1 $npm_config_cache" >> "${0%/*}/npm.log"');
    const run = (script: string) => spawnSync('/bin/bash', [path.join(here, script)], {
      encoding: 'utf8', env: { ...process.env, npm_config_cache: '', HOME: path.join(dir, 'no-home'), PATH: `${dir}:${process.env.PATH}`, TDCC_ENVIRONMENT_CACHE: dir },
    });
    const expected = `ci ${path.resolve(here, '../..')}/.cache/npm`;
    expect(run('cloud-setup.sh').status).toBe(0); // state: limited
    expect(readFileSync(path.join(dir, 'npm.log'), 'utf8').split('\n')).toContain(expected);
    rmSync(path.join(dir, 'npm.log'));
    writeFileSync(path.join(dir, 'status.txt'), 'backend: none\nnpm: ready 0000000000000000\nstate: limited\n'); // lockfile "changed"
    expect(run('cloud-maintain.sh').status).toBe(0);
    expect(readFileSync(path.join(dir, 'npm.log'), 'utf8').split('\n')).toContain(expected);
  }, 30_000); // two full shell scripts: over 5 s on a busy CI runner
  it('doctor fails for a missing compiler and does not print Ready', () => {
    const r = spawnSync('/bin/bash', [path.join(here, 'doctor.sh'), '--versions'], {
      encoding: 'utf8', env: { ...process.env, GCC: '', PATH: '/nonexistent-tdcc-tools' },
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('Missing or incompatible gcc');
    expect(r.stdout).not.toContain('Ready');
  });
  it('doctor prints Ready when every probe behaves like the CI toolchain', () => {
    const r = doctor();
    expect(r.stderr).toBe('');
    expect(r.stdout).toContain('gcc: gcc (Ubuntu 13.3.0-6ubuntu2) 13.3.0');
    expect(r.stdout).toMatch(/^Ready: /m);
    expect(r.status).toBe(0);
  });
  it.each([
    ['a sanitizer that misses a heap overflow', { FAKE_ASAN_MISS: '1' }, /AddressSanitizer \(gcc\) catching a heap overflow failed/],
    ['valgrind that misses a leak', { FAKE_VALGRIND_MISS: '1' }, /valgrind finding a leak failed/],
    ['gdb that cannot reach a breakpoint where randomisation is blocked', { FAKE_GDB_ASLR: '1', FAKE_GDB_NO_STOP: '1' }, /GDB reaching a breakpoint failed/],
    ['lldb that cannot launch even with randomisation left on', { FAKE_GDB_ASLR: '1', FAKE_LLDB_BROKEN: '1' }, /LLDB reaching a breakpoint failed/],
    ['lldb blocked from turning randomisation off while gdb is not', { FAKE_LLDB_ASLR: '1' }, /LLDB reaching a breakpoint failed/],
    ['gdb without Python', { FAKE_GDB_NO_PYTHON: '1' }, /GDB Python failed/],
    ['a plain gcc that is not gcc 13 (the verifier and tools/trace call gcc)', { FAKE_GCC_VERSION: 'gcc (Debian 14.2.0-19) 14.2.0' }, /Missing or incompatible gcc \(/],
    ['a GCC override that is not gcc 13', { GCC: 'gcc-14' }, /Missing or incompatible gcc-14/],
    ['a Node older than 22', { FAKE_NODE: 'v20.19.0' }, /Node v20\.19\.0 is older than 22, which CI runs\. The container backend ships 22\.22\.2/],
  ])('doctor fails for %s', (_name, env, message) => {
    const r = doctor(env);
    expect(r.stderr).toMatch(message);
    expect(r.stdout).not.toContain('Ready');
    expect(r.status).toBe(1);
  });
  it('doctor warns, records it and stays Ready when only turning off address randomisation is blocked', () => {
    const r = doctor({ FAKE_GDB_ASLR: '1' });
    expect(r.stderr).toContain('CI is the authority');
    expect(r.stdout).toMatch(/^aslr: blocked /m);
    expect(r.stdout).toMatch(/^Ready: /m);
    expect(r.status).toBe(0);
    expect(doctor().stdout).not.toContain('aslr:');
  });
  it('setup ends in state: ready and keeps the limit in the status file when randomisation is blocked', () => {
    const bin = mkdtempSync(path.join(scratch, 'aslr-'));
    tool(bin, 'npm', 'exit 0');
    const cache = path.join(bin, 'environment');
    const r = spawnSync(process.execPath, [path.join(here, 'cli.mjs'), 'setup', '--host'], {
      encoding: 'utf8', env: { ...process.env, GCC: '', CLANG22: '', LLDB22: '', FAKE_GDB_ASLR: '1',
        PATH: `${bin}:${fakes}:${process.env.PATH}`, TDCC_ENVIRONMENT_CACHE: cache },
    });
    expect(r.status).toBe(0);
    const status = readFileSync(path.join(cache, 'status.txt'), 'utf8');
    expect(status).toMatch(/^aslr: blocked /m);
    expect(status).toMatch(/^native: ready$/m);
    expect(status).toMatch(/^state: ready$/m);
  });
  it('doctor accepts any Node 22, even below package.json engines, without a warning', () => {
    const r = doctor({ FAKE_NODE: 'v22.22.0' });
    expect(r.stderr).toBe('');
    expect(r.stdout).toMatch(/^Ready: /m);
    expect(r.status).toBe(0);
  });
  it('doctor accepts a newer Node that satisfies engines, with a warning that CI runs 22', () => {
    const r = doctor({ FAKE_NODE: 'v24.11.0' });
    expect(r.stderr).toContain('warning: node v24.11.0; CI runs Node 22.');
    expect(r.stdout).toMatch(/^Ready: /m);
    expect(r.status).toBe(0);
  });
  it('gives a mirror of the same base digest the same image tag', () => {
    const digest = readFileSync(path.join(here, 'Dockerfile'), 'utf8').match(/^ARG BASE=\S+(@sha256:[0-9a-f]{64})$/m)![1];
    const tag = (base: string) => spawnSync(process.execPath, ['--input-type=module', '-e',
      `import { image } from ${JSON.stringify(path.join(here, 'cli.mjs'))}; console.log(image);`], {
      encoding: 'utf8', env: { ...process.env, TDCC_BASE_IMAGE: base },
    }).stdout.trim();
    expect(tag(`docker.io/library/ubuntu:24.04${digest}`)).toBe(image);
    expect(image).toMatch(/^tdcc-dev:[0-9a-f]{16}$/);
  });
  it('lets apt (the unprivileged _apt user) read the CA secret in every build step', () => {
    const mounts = readFileSync(path.join(here, 'Dockerfile'), 'utf8').match(/--mount=type=secret\S*/g) ?? [];
    expect(mounts.length).toBeGreaterThan(0);
    for (const mount of mounts) expect(mount, 'add mode=0444: the default 0400 secret is unreadable to apt').toContain('mode=0444');
  });
  it('uses the same native installer in CI and Docker', () => {
    const workflow = readFileSync(path.resolve(here, '../../.github/workflows/ci.yml'), 'utf8');
    const dockerfile = readFileSync(path.join(here, 'Dockerfile'), 'utf8');
    expect(workflow).toContain('bash tools/environment/install-native.sh');
    expect(workflow).not.toContain('apt-get install');
    expect(dockerfile).toContain('bash /tmp/install-native.sh');
  });
  it('lets CI cache the .deb files of every apt install', () => {
    const workflow = readFileSync(path.resolve(here, '../../.github/workflows/ci.yml'), 'utf8');
    const script = readFileSync(path.join(here, 'install-native.sh'), 'utf8');
    const installs = workflow.match(/^\s*run: .*install-native\.sh.*$/gm) ?? [];
    expect(installs.length).toBe(2);
    // The runner creates the folder first; created by root inside the script, ~/.cache would be root-owned (EACCES later).
    for (const run of installs) expect(run).toContain('mkdir -p "$HOME/.cache/tdcc-apt" && sudo TDCC_APT_ARCHIVES="$HOME/.cache/tdcc-apt" bash');
    expect(workflow.match(/path: ~\/\.cache\/tdcc-apt$/gm)?.length).toBe(2);
    // Every install goes through the array that adds the archive folder; a bare apt-get install would bypass the cache.
    expect(script).toContain('apt_install+=(-o "Dir::Cache::archives=$TDCC_APT_ARCHIVES")');
    expect(script.match(/^[^#\n]*apt-get install/gm)).toEqual(['apt_install=(apt-get install']);
    // Playwright's own apt install (--with-deps, after install-native.sh) lands in the cached folder too.
    expect(script).toContain('echo "Dir::Cache::archives \\"$TDCC_APT_ARCHIVES/\\";" > /etc/apt/apt.conf.d/99tdcc-archives');
    expect(workflow).toMatch(/npx playwright install --with-deps chromium\n\s+sudo chmod -R a\+rX "\$HOME\/\.cache\/tdcc-apt"/);
  });
});
