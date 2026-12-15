$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME\Modules;$env:PSModulePath"
$root = Split-Path -Parent $PSScriptRoot
$posUrl = 'http://localhost:18783'
$apiUrl = 'http://localhost:18784/api'
$container = 'odoo-cafe-pos-demo'

function Run([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed (exit $LASTEXITCODE)." }
}

function Install-Tool([string]$Id) {
    if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
        Write-Host 'Installing Microsoft WinGet...'
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Install-PackageProvider -Name NuGet -MinimumVersion 2.8.5.201 -Scope CurrentUser -Force | Out-Null
        Install-Module Microsoft.WinGet.Client -Repository PSGallery -Scope CurrentUser -Force
        Repair-WinGetPackageManager -Force
    }
    Write-Host "Installing $Id..."
    Run winget.exe @('install','--exact','--id',$Id,'--source','winget','--accept-source-agreements','--accept-package-agreements')
    $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' +
        [Environment]::GetEnvironmentVariable('Path','User') + ';' + $env:Path
}

function Find-Node {
    foreach ($candidate in @((Get-Command node.exe -ErrorAction SilentlyContinue).Source, "$env:ProgramFiles\nodejs\node.exe")) {
        if (-not $candidate -or -not (Test-Path -LiteralPath $candidate)) { continue }
        $version = [version]((& $candidate --version).TrimStart('v'))
        if (($version -ge [version]'22.12' -or ($version.Major -eq 20 -and $version.Minor -ge 19)) -and
            (Test-Path (Join-Path (Split-Path $candidate) 'npm.cmd'))) { return $candidate }
    }
}

function Find-Docker {
    $command = Get-Command docker.exe -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    $desktop = "$env:ProgramFiles\Docker\Docker\resources\bin\docker.exe"
    if (Test-Path -LiteralPath $desktop) { return $desktop }
}

function Test-Docker {
    $ErrorActionPreference = 'Continue'
    & $docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    return $LASTEXITCODE -eq 0
}

function Test-Http([string]$Url, [string]$Expected) {
    try {
        $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
        return $response.StatusCode -eq 200 -and $response.Content.Contains($Expected)
    } catch { return $false }
}

function Stop-BackendForPrismaUpdate {
    $enginePath = Join-Path $root 'backend\node_modules\.prisma\client\query_engine-windows.dll.node'
    $listeners = Get-NetTCPConnection -LocalPort 18784 -State Listen -ErrorAction SilentlyContinue
    foreach ($ownerId in ($listeners.OwningProcess | Sort-Object -Unique)) {
        if (-not $ownerId) { continue }
        $server = Get-Process -Id $ownerId -ErrorAction SilentlyContinue
        if ($server -and $server.ProcessName -eq 'node' -and $server.Modules.FileName -contains $enginePath) {
            Write-Host 'Restarting the local POS API to update Prisma...'
            $server.Kill()
            if (-not $server.WaitForExit(10000)) { throw 'The local POS API did not release Prisma in time.' }
        }
    }
}

function Start-LocalServer([string]$Component, [string[]]$Arguments, [string]$Url, [string]$Expected) {
    if (Test-Http $Url $Expected) { return }
    $folder = Join-Path $root $Component
    $errorLog = Join-Path $folder 'setup-server-error.log'
    $options = @{
        FilePath = $node
        ArgumentList = $Arguments
        WorkingDirectory = $folder
        RedirectStandardOutput = Join-Path $folder 'setup-server.log'
        RedirectStandardError = $errorLog
        WindowStyle = 'Hidden'
        PassThru = $true
    }
    $process = Start-Process @options
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        if ($process.HasExited) { break }
        if (Test-Http $Url $Expected) { return }
        Start-Sleep -Seconds 1
    }
    throw "$Component did not start. See $errorLog."
}

try {
    $node = Find-Node
    if (-not $node) {
        Install-Tool 'OpenJS.NodeJS.LTS'
        $node = Find-Node
        if (-not $node) { throw 'A compatible Node.js and npm were not found after installation.' }
    }
    $env:Path = (Split-Path $node) + ';' + $env:Path
    $npm = Join-Path (Split-Path $node) 'npm.cmd'

    $docker = Find-Docker
    if (-not $docker) {
        $wsl = Get-Command wsl.exe -ErrorAction SilentlyContinue
        if (-not $wsl) { throw 'This Windows installation needs WSL 2 support to run Docker Desktop.' }
        & $wsl.Source --status *> $null
        if ($LASTEXITCODE -ne 0) {
            $install = Start-Process -FilePath $wsl.Source -ArgumentList '--install --no-distribution --no-launch' -Verb RunAs -Wait -PassThru
            if ($install.ExitCode -notin @(0,3010)) { throw "WSL installation failed ($($install.ExitCode))." }
            $resumeKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce'
            if (-not (Test-Path $resumeKey)) { New-Item $resumeKey -Force | Out-Null }
            $launcher = Join-Path $root 'setup.bat'
            if ($env:CAFE_POS_RESUMED) { throw 'WSL is still unavailable after restart. Check Windows virtualization support.' }
            $resumeScript = '$env:CAFE_POS_RESUMED=1; & ''{0}''' -f $launcher.Replace("'", "''")
            $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($resumeScript))
            $resumeCommand = "powershell.exe -NoProfile -EncodedCommand $encoded"
            Set-ItemProperty $resumeKey -Name CafePosSetup -Value $resumeCommand
            exit 3010
        }
        Install-Tool 'Docker.DockerDesktop'
        $docker = Find-Docker
        if (-not $docker) { throw 'Docker Desktop was not found after installation.' }
    }
    if (-not (Test-Docker)) {
        Write-Host 'Starting Docker Desktop...'
        Run $docker @('desktop','start','--detach')
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            if (Test-Docker) { break }
            Start-Sleep -Seconds 2
        }
        if (-not (Test-Docker)) { throw 'Docker Engine is unavailable. Check Docker Desktop setup or Windows restart requirements.' }
    }

    $existing = Run $docker @('ps','-aq','--filter',"name=^/$container$")
    if ($existing) {
        $config = (Run $docker @('inspect',$container) | Out-String | ConvertFrom-Json)[0]
        $binding = $config.HostConfig.PortBindings.'5432/tcp' | Select-Object -First 1
        $passwordEntry = $config.Config.Env | Where-Object { $_.StartsWith('POSTGRES_PASSWORD=') } | Select-Object -First 1
        if (-not $passwordEntry -or $binding.HostIp -ne '127.0.0.1' -or $binding.HostPort -ne '18785' -or
            $config.Config.Env -notcontains 'POSTGRES_DB=cafe_pos' -or $config.Config.Image -ne 'postgres:16-alpine') {
            throw "Docker container $container exists with unexpected settings."
        }
        $password = $passwordEntry.Substring('POSTGRES_PASSWORD='.Length)
        if (-not $config.State.Running) { Run $docker @('start',$container) | Out-Null }
    } else {
        $password = [guid]::NewGuid().ToString('N')
        Run $docker @('run','-d','--name',$container,'-p','127.0.0.1:18785:5432','-e',"POSTGRES_PASSWORD=$password",
            '-e','POSTGRES_DB=cafe_pos','postgres:16-alpine') | Out-Null
    }

    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        & $docker exec $container pg_isready -h 127.0.0.1 -U postgres -d cafe_pos | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 1
    }
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not become ready.' }

    foreach ($component in @('backend','frontend')) {
        Push-Location (Join-Path $root $component)
        try {
            $lockHash = (Get-FileHash 'package-lock.json').Hash
            $stamp = 'node_modules\.setup-lock'
            if (-not (Test-Path $stamp) -or (Get-Content $stamp -Raw).Trim() -ne $lockHash) {
                if ($component -eq 'backend') { Stop-BackendForPrismaUpdate }
                Run $npm @('ci','--no-audit','--no-fund')
                Set-Content -LiteralPath $stamp -Value $lockHash
            }
        } finally { Pop-Location }
    }

    $env:DATABASE_URL = "postgresql://postgres:$([uri]::EscapeDataString($password))@127.0.0.1:18785/cafe_pos"
    $env:PORT = '18784'
    $env:LISTEN_HOST = 'localhost'
    $env:FRONTEND_URL = $posUrl
    $env:VITE_API_URL = $apiUrl
    $env:NODE_ENV = 'development'
    $keyFile = Join-Path $root 'backend\.env.setup.local'
    if (-not (Test-Path $keyFile)) {
        @([guid]::NewGuid().ToString('N'), [guid]::NewGuid().ToString('N')) | Set-Content -LiteralPath $keyFile
    }
    $env:JWT_SECRET, $env:JWT_REFRESH_SECRET = Get-Content -LiteralPath $keyFile

    Push-Location (Join-Path $root 'backend')
    try {
        $schemaStamp = 'node_modules/.prisma/client/.setup-schema'
        $schemaHash = (Get-FileHash 'prisma/schema.prisma').Hash
        $engine = 'node_modules/.prisma/client/query_engine-windows.dll.node'
        if (-not (Test-Path $engine) -or -not (Test-Path $schemaStamp) -or
            (Get-Content $schemaStamp -Raw).Trim() -ne $schemaHash) {
            Stop-BackendForPrismaUpdate
            Run $node @('node_modules/prisma/build/index.js','generate')
            Set-Content -LiteralPath $schemaStamp -Value $schemaHash
        }
        Run $node @('node_modules/prisma/build/index.js','migrate','deploy')
        Run $node @('prisma/seed.js','--setup')
    } finally { Pop-Location }

    Start-LocalServer 'backend' @('server.js') "$apiUrl/health" '{"status":"ok"}'
    Start-LocalServer 'frontend' @('node_modules/vite/bin/vite.js','--host','localhost','--port','18783','--strictPort') "$posUrl/pos" '/src/main.jsx'
    Write-Host "POS is ready at $posUrl/pos"
    Write-Host 'Demo cashier: rahul@cafe.com / Rahul@123'
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
