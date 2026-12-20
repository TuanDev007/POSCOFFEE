$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$frameworks = @(
    (Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'),
    (Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319')
)
$framework = $frameworks | Where-Object {
    Test-Path -LiteralPath (Join-Path $_ 'csc.exe') -PathType Leaf
} | Select-Object -First 1
if (-not $framework) { throw 'The Windows .NET Framework C# compiler could not be found.' }

$source = Join-Path $PSScriptRoot 'SetupWindow.cs'
$runtime = Join-Path $root '.local-pos/runtime'
[IO.Directory]::CreateDirectory($runtime) | Out-Null
$executable = Join-Path $runtime 'POSCOFFEE-Setup.exe'
if ((Test-Path -LiteralPath $executable) -and
    (Get-Item -LiteralPath $executable).LastWriteTimeUtc -ge (Get-Item -LiteralPath $source).LastWriteTimeUtc -and
    (Get-Item -LiteralPath $executable).LastWriteTimeUtc -ge (Get-Item -LiteralPath $PSCommandPath).LastWriteTimeUtc) { return }
& (Join-Path $framework 'csc.exe') /nologo /target:winexe /platform:anycpu /optimize+ /langversion:5 /codepage:65001 `
    /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "/out:$executable" $source
if ($LASTEXITCODE -ne 0) { throw "Setup window compilation failed (exit $LASTEXITCODE)." }
Write-Host "Built $executable"
