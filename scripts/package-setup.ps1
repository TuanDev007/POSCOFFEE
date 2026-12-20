$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$releaseFolder = Join-Path $root '.local-pos/packages'
$installer = Join-Path $releaseFolder 'POSCOFFEE-Installer.exe'
$compiler = @(
    (Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe')
    (Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319/csc.exe')
) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (-not $compiler) { throw '.NET Framework C# compiler was not found.' }

& (Join-Path $PSScriptRoot 'build-setup.ps1')
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
New-Item -ItemType Directory -Path $releaseFolder -Force | Out-Null
$buildFolder = Join-Path $releaseFolder ('build-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $buildFolder | Out-Null
$archive = Join-Path $buildFolder 'payload.zip'
$candidate = Join-Path $buildFolder 'POSCOFFEE-Installer.exe'

$rootFiles = @(
    'setup.bat', 'README.md',
    'backend/server.js', 'backend/package.json', 'backend/package-lock.json',
    'frontend/index.html', 'frontend/package.json', 'frontend/package-lock.json',
    'frontend/vite.config.js', 'frontend/tailwind.config.js', 'frontend/postcss.config.js',
    'frontend/eslint.config.js', 'scripts/setup.ps1', 'scripts/setup-runtime.ps1', 'scripts/setup.test.cjs',
    'scripts/SetupWindow.cs', 'scripts/build-setup.ps1',
    'docs/AI.md', 'docs/KHO-BOM.md'
)
$optional = @('docs/AI.md', 'docs/KHO-BOM.md')
$sourceFolders = @('backend/src', 'backend/prisma', 'frontend/src', 'frontend/public')
$allowedExtensions = @(
    '.js', '.jsx', '.cjs', '.mjs', '.ts', '.tsx', '.css', '.html', '.json',
    '.sql', '.prisma', '.toml', '.md', '.txt', '.jpg', '.jpeg', '.png', '.ico',
    '.svg', '.webp', '.woff2', '.woff', '.ttf', '.mp4', '.webm', '.mp3'
)
$allowedAttributes = [IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Hidden -bor [IO.FileAttributes]::System
$blockedFolders = @('node_modules', 'dist', 'coverage', 'backup', 'backups', 'logs', 'tmp', 'data', 'secrets', 'credentials')

function Add-PayloadFile([IO.Compression.ZipArchive] $Zip, [IO.FileInfo] $File, [string] $Entry) {
    if ($File.Attributes -band $allowedAttributes) { throw "Excluded file: $Entry" }
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($Zip, $File.FullName, $Entry, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
}

function Add-SourceFolder([IO.Compression.ZipArchive] $Zip, [string] $RelativeFolder) {
    $folder = Get-Item -LiteralPath (Join-Path $root $RelativeFolder)
    if ($folder.Attributes -band $allowedAttributes) { throw "Excluded folder: $RelativeFolder" }
    foreach ($item in Get-ChildItem -LiteralPath $folder.FullName) {
        if (($item.Attributes -band $allowedAttributes) -or $item.Name.StartsWith('.')) { continue }
        $entry = "$RelativeFolder/$($item.Name)"
        if ($item.PSIsContainer) {
            if ($item.Name -notin $blockedFolders) { Add-SourceFolder $Zip $entry }
        } elseif (($item.Extension -in $allowedExtensions -or $entry -match '^frontend/public/intro/assets/fonts/mulish-[0-2]$') -and $item.Name -notmatch '(?i)(^|[. _-])(secret|secrets|backup|credentials?|dump)([. _-]|$)') {
            Add-PayloadFile $Zip $item $entry
        }
    }
}

try {
    $zip = [IO.Compression.ZipFile]::Open($archive, [IO.Compression.ZipArchiveMode]::Create)
    try {
        # Include only the compiled launcher from the private runtime directory.
        foreach ($entry in ($rootFiles + '.local-pos/runtime/POSCOFFEE-Setup.exe')) {
            $file = Join-Path $root $entry
            if ($entry -in $optional -and -not (Test-Path -LiteralPath $file -PathType Leaf)) { continue }
            Add-PayloadFile $zip (Get-Item -LiteralPath $file) $entry
        }
        foreach ($entry in $sourceFolders) { Add-SourceFolder $zip $entry }
    } finally { $zip.Dispose() }

    # Include the ZIP as an assembly resource so the EXE can travel by itself.
    & $compiler '/nologo' '/target:winexe' '/platform:anycpu' '/optimize+' '/codepage:65001' `
        '/reference:System.Windows.Forms.dll' '/reference:System.IO.Compression.dll' `
        "/resource:$archive,PosCoffee.Payload.zip" "/out:$candidate" (Join-Path $PSScriptRoot 'PackageInstaller.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Failed to compile the installer.' }
    $verification = Start-Process -FilePath $candidate -ArgumentList '/verify' -WindowStyle Hidden -Wait -PassThru
    if ($verification.ExitCode -ne 0) { throw 'The installer rejected the packaged source.' }
    Move-Item -LiteralPath $candidate -Destination $installer -Force
    Write-Host "Installer ready: $installer"
} finally {
    foreach ($file in @($archive, $candidate)) {
        if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file }
    }
    Remove-Item -LiteralPath $buildFolder
}
