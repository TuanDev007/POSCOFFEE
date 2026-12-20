# Windows PowerShell 5.1. Keep native binary dumps out of the text pipeline.
$local = Join-Path $root '.local-pos'
$volume = 'poscoffee-pg16-data'
$image = 'postgres:16-alpine'
$pgPath = '/var/lib/postgresql/data'
$marker = Join-Path $local 'volume-switch.pending'
$vault = Join-Path $local 'postgres.dpapi'
$stampFile = Join-Path $local 'backend.version'

function Get-PosProcess([string]$Component) {
    $port = if ($Component -eq 'backend') { 18784 } else { 18783 }
    $listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($ownerId in ($listeners.OwningProcess | Sort-Object -Unique)) {
        if (!$ownerId) { continue }
        $server = Get-Process -Id $ownerId -ErrorAction Stop
        $prefix = (Join-Path $root "$Component\node_modules") + '\'
        $owned = $server.ProcessName -eq 'node' -and ($server.Modules.FileName | Where-Object {
            $_ -and $_.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)
        })
        if (!$owned) {
            $cmd = (Get-CimInstance Win32_Process -Filter "ProcessId=$ownerId").CommandLine
            $entry = if ($Component -eq 'backend') { 'server.js' } else { 'node_modules\vite\bin\vite.js' }
            $owned = $server.ProcessName -eq 'node' -and $cmd -and $cmd.Contains((Join-Path $root "$Component\$entry"))
        }
        if (!$owned) { throw "Port $port is occupied by another application. No process was stopped." }
        $server
    }
}

function Stop-PosServer([string]$Component) {
    foreach ($server in (Get-PosProcess $Component)) {
        Write-Host "Stopping POS $Component..."
        $server.Kill()
        if (!$server.WaitForExit(10000)) { throw "Cannot stop $Component." }
    }
}

function Get-BackendVersion {
    $dir = Join-Path $root 'backend'
    $files = @(Get-ChildItem -LiteralPath (Join-Path $dir 'src') -Recurse -File | Where-Object Name -NotLike '*.test.js')
    foreach ($name in 'server.js','package.json','package-lock.json','prisma\schema.prisma') {
        $files += Get-Item -LiteralPath (Join-Path $dir $name)
    }
    $lines = foreach ($file in ($files | Sort-Object FullName)) {
        $file.FullName.Substring($dir.Length) + ':' + (Get-FileHash -LiteralPath $file.FullName).Hash
    }
    $sha = [Security.Cryptography.SHA256]::Create()
    try { [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(($lines -join "|")))) }
    finally { $sha.Dispose() }
}

function Wait-Database {
    for ($attempt = 0; $attempt -lt 45; $attempt++) {
        & $docker exec $container pg_isready -h 127.0.0.1 -U postgres -d cafe_pos | Out-Null
        if ($LASTEXITCODE -eq 0) { return }
        Start-Sleep 1
    }
    throw 'PostgreSQL did not become ready.'
}

function Backup-Database {
    $dir = Join-Path $local 'backups'
    [IO.Directory]::CreateDirectory($dir) | Out-Null
    $name = 'cafe_pos-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.dump'
    $file = Join-Path $dir $name
    $tmp = "/tmp/$name"
    Write-Host 'Backing up PostgreSQL...'
    try {
        Run $docker @('exec',$container,'pg_dump','-Fc','-U','postgres','-d','cafe_pos','-f',$tmp)
        Run $docker @('exec',$container,'pg_restore','-f','/dev/null',$tmp)
        $digest = (Run $docker @('exec',$container,'sha256sum',$tmp)).Split(' ')[0]
        Run $docker @('cp',"${container}:$tmp","$file.partial")
        if ((Get-FileHash -LiteralPath "$file.partial").Hash -ne $digest) { throw 'Backup checksum mismatch.' }
        Move-Item -LiteralPath "$file.partial" -Destination $file -ErrorAction Stop
        Write-Host "Backup verified: $file"
    } finally {
        & $docker exec $container unlink $tmp 2>$null | Out-Null
    }
}

function Test-Volume {
    $names = Run $docker @('volume','ls','--format','{{.Name}}')
    return $names -contains $volume
}

function Start-DatabaseContainer([string]$Password) {
    $env:POSTGRES_PASSWORD = $Password
    try {
        Run $docker @('run','-d','--name',$container,'-p','127.0.0.1:18785:5432',
            '--mount',"type=volume,src=$volume,dst=$pgPath",'-e','POSTGRES_PASSWORD',
            '-e','POSTGRES_DB=cafe_pos',$image) | Out-Null
    } finally { Remove-Item Env:POSTGRES_PASSWORD -ErrorAction SilentlyContinue }
    Wait-Database
    Run $docker @('exec',$container,'pg_isready','-U','postgres','-d','cafe_pos') | Out-Null
}

function Save-DatabaseCredential([string]$Password) {
    $cipher = ConvertFrom-SecureString (ConvertTo-SecureString $Password -AsPlainText -Force)
    Set-Content -LiteralPath $vault -Value $cipher -Encoding ASCII
}

function Switch-DatabaseVolume([string]$SourceName, [string]$Password) {
    if ($SourceName -notmatch '^[a-f0-9]{64}$' -or (Test-Volume)) {
        throw 'Unexpected database volume. Existing data left unchanged.'
    }
    $old = $container + '-before-' + (Get-Date -Format 'yyyyMMddHHmmss')
    Stop-PosServer 'backend'
    Backup-Database
    Write-Host "Moving PostgreSQL to $volume. Keeping original container $old."
    Set-Content -LiteralPath $marker -Value $old
    $renamed = $false
    try {
        Run $docker @('stop','--timeout','60',$container) | Out-Null
        if ((Run $docker @('inspect','-f','{{.State.ExitCode}}',$container)) -ne '0') { throw 'Database shutdown was not clean.' }
        Run $docker @('volume','create',$volume) | Out-Null
        Run $docker @('run','--rm','--network','none','--entrypoint','sh',
            '--mount',"type=volume,src=$SourceName,dst=/source,readonly",
            '--mount',"type=volume,src=$volume,dst=$pgPath",$image,'-ec',
            'cd /var/lib/postgresql/data && test ! -e PG_VERSION && cp -a /source/. . && diff -qr /source .')
        Run $docker @('rename',$container,$old)
        $renamed = $true
        Start-DatabaseContainer $Password
        Run $docker @('exec',$container,'psql','-U','postgres','-d','cafe_pos','-Atc','SELECT 1') | Out-Null
    } catch {
        if ($renamed -and (Run $docker @('ps','-aq','--filter',"name=^/$container$"))) {
            Run $docker @('stop',$container) | Out-Null
            Run $docker @('rename',$container,"$old-failed")
        }
        if ($renamed) { Run $docker @('rename',$old,$container) }
        Run $docker @('start',$container) | Out-Null
        throw
    }
    [IO.File]::Delete($marker)
}
