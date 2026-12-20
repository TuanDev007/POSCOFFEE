const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');

test('setup and deployments migrate without loading sample accounts', () => {
  const pkg = JSON.parse(read('backend/package.json'));
  assert.equal(pkg.scripts.seed, undefined);
  assert.equal(pkg.prisma?.seed, undefined);
  for (const file of ['scripts/setup.ps1', 'render.yaml', 'backend/render.yaml']) {
    const code = read(file);
    assert.match(code, /migrate.*deploy/);
    assert.doesNotMatch(code, /\bseed\b|bulk_seed|demo_reset/i);
  }
});

test('login and registration do not advertise shared credentials', () => {
  for (const page of ['Login', 'Signup']) {
    const code = read('frontend/src/views/' + page + '.jsx');
    assert.doesNotMatch(code, /@cafe\.com|Tài khoản dùng thử/i);
  }
  assert.match(read('frontend/src/views/Login.jsx'), /to="\/signup"/);
});

test('Windows launcher and package include the runtime, without local state', () => {
  const launcher = read('setup.bat');
  const runtime = '.local-pos/runtime/POSCOFFEE-Setup.exe';
  assert.ok(launcher.replaceAll('\\', '/').includes('%~dp0' + runtime));
  assert.match(launcher, /set "launch=\/start"/);
  assert.doesNotMatch(launcher, /%~dp0POSCOFFEE-Setup\.exe/i);
  const pack = read('scripts/package-setup.ps1');
  assert.ok(pack.includes(runtime));
  assert.ok(read('scripts/PackageInstaller.cs').includes(runtime));
  for (const file of ['setup-runtime.ps1', 'SetupWindow.cs', 'build-setup.ps1']) {
    assert.ok(pack.includes('scripts/' + file));
  }
  assert.doesNotMatch(pack.match(/\$rootFiles = @\([\s\S]*?\)/)[0], /\.env|\.local-pos|\.dump|\.dpapi/);
});

test('runtime refuses unrelated listeners, failed backups and conflicting volumes',
  { skip: process.platform !== 'win32' }, () => {
    const script = `
      $ErrorActionPreference = 'Stop'
      $root = (Get-Location).Path
      . ./scripts/setup-runtime.ps1
      function Get-NetTCPConnection { [pscustomobject]@{ OwningProcess = 999 } }
      function Get-Process { [pscustomobject]@{ ProcessName='other' } }
      function Get-CimInstance { [pscustomobject]@{ CommandLine='other' } }
      try { Stop-PosServer 'backend'; throw 'unexpected stop' }
      catch { if ($_.Exception.Message -notlike 'Port 18784*') { throw } }
      function Test-Volume { return $true }
      try { Switch-DatabaseVolume ('a' * 64) 'fake'; throw 'unexpected switch' }
      catch { if ($_.Exception.Message -notlike 'Unexpected database volume*') { throw } }
      $local = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
      function Run { throw 'simulated dump failure' }
      function Invoke-FakeDocker {}
      $docker = 'Invoke-FakeDocker'
      try { Backup-Database; throw 'unexpected backup' }
      catch { if ($_.Exception.Message -ne 'simulated dump failure') { throw } }
      [IO.Directory]::Delete((Join-Path $local 'backups'))
      [IO.Directory]::Delete($local)
    `;
    require('node:child_process').execFileSync('powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
      {cwd: path.resolve(__dirname, '..')});
  });
