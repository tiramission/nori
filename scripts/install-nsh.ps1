<#
.SYNOPSIS
  Install a pinned NSH CLI (default 0.12.0) and its windows-linker component from official GitHub Release
  archives into $TargetDir (default: %LOCALAPPDATA%\nsh) with SHA256 verification.

.DESCRIPTION
  Designed for GitHub Actions windows-latest runners (and clean VMs).
  Never executes install.ps1, never runs `nsh upgrade`, never modifies user/system PATH registry keys.
  Verifies `nsh --version` and `nsh component list` after installation.
#>
[CmdletBinding()]
param(
  [string]$Version = "0.12.0",
  [string]$Commit = "7b4d3a7",
  [string]$TargetDir = (Join-Path $env:LOCALAPPDATA "nsh")
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$tag = "v$Version"
$base = "https://github.com/longbridge/nsh/releases/download/$tag"
$work = Join-Path ([System.IO.Path]::GetTempPath()) ("nsh-setup-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $work | Out-Null

function Download-Verified([string]$name) {
  $dst = Join-Path $work $name
  $shaFile = Join-Path $work ($name + ".sha256")
  Write-Output "Downloading $base/$name"
  & curl.exe -fL --retry 4 --retry-all-errors --connect-timeout 20 -o $dst "$base/$name"
  if ($LASTEXITCODE -ne 0) { throw "Failed to download $name" }
  & curl.exe -fL --retry 4 --retry-all-errors --connect-timeout 20 -o $shaFile "$base/$name.sha256"
  if ($LASTEXITCODE -ne 0) { throw "Failed to download $name.sha256" }

  $expectedText = Get-Content -LiteralPath $shaFile -Raw
  $m = [regex]::Match($expectedText, "[0-9a-fA-F]{64}")
  if (-not $m.Success) { throw "Unrecognized .sha256 file content for $name" }
  $expected = $m.Value.ToLowerInvariant()
  $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $dst).Hash.ToLowerInvariant()
  if ($actual -ne $expected) { throw "SHA256 mismatch for ${name}: expected $expected, got $actual" }
  Write-Output "SHA256 verified for $name ($actual)"
  return $dst
}

try {
  $zipPath = Download-Verified "nsh-windows-x86_64.zip"
  $linkerPath = Download-Verified "nsh-windows-linker.tar.gz"

  $zipExtract = Join-Path $work "zip"
  Expand-Archive -LiteralPath $zipPath -DestinationPath $zipExtract -Force
  $nshRoot = Join-Path $zipExtract "nsh"
  if (-not (Test-Path -LiteralPath (Join-Path $nshRoot "bin\nsh.exe"))) {
    # Fallback if archive has no top-level nsh/ directory.
    $nshExeFound = Get-ChildItem -Path $zipExtract -Recurse -Filter "nsh.exe" | Select-Object -First 1
    if (-not $nshExeFound) { throw "nsh.exe not found inside nsh-windows-x86_64.zip" }
    $nshRoot = $nshExeFound.Directory.Parent.FullName
  }

  New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
  robocopy $nshRoot $TargetDir /E /NFL /NDL /NJH /NJS | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy NSH runtime into TargetDir failed ($LASTEXITCODE)" }

  # Extract linker component.
  $linkExtract = Join-Path $work "linker"
  New-Item -ItemType Directory -Force -Path $linkExtract | Out-Null
  & tar.exe -xzf $linkerPath -C $linkExtract
  if ($LASTEXITCODE -ne 0) { throw "tar extraction of windows-linker failed" }

  $linkerJsonSrc = Get-ChildItem -Path $linkExtract -Recurse -Filter "windows-linker.json" -File -ErrorAction SilentlyContinue | Select-Object -First 1
  $compDir = Join-Path $TargetDir "components"
  New-Item -ItemType Directory -Force -Path $compDir | Out-Null
  if ($linkerJsonSrc) {
    Copy-Item -LiteralPath $linkerJsonSrc.FullName -Destination (Join-Path $compDir "windows-linker.json") -Force
  } else {
    $compJson = @{ version = $Version; commit = $Commit } | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText((Join-Path $compDir "windows-linker.json"), $compJson, (New-Object System.Text.UTF8Encoding($false)))
  }

  $linkDir = Get-ChildItem -Path $linkExtract -Recurse -Directory -Filter "nsh-windows-app.link" -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $linkDir) {
    $lld = Get-ChildItem -Path $linkExtract -Recurse -Filter "ld.lld.exe" -File | Select-Object -First 1
    if (-not $lld) { throw "ld.lld.exe not found in nsh-windows-linker.tar.gz" }
    # <linkDir>/bin/ld.lld.exe
    $linkDirPath = $lld.Directory.Parent.FullName
  } else {
    $linkDirPath = $linkDir.FullName
  }

  $destLink = Join-Path $TargetDir "runtime\windows\nsh-windows-app.link"
  if (Test-Path -LiteralPath $destLink) { Remove-Item -LiteralPath $destLink -Recurse -Force -Confirm:$false }
  New-Item -ItemType Directory -Force -Path $destLink | Out-Null
  robocopy $linkDirPath $destLink /E /NFL /NDL /NJH /NJS | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy windows-linker failed ($LASTEXITCODE)" }

  $nshExe = Join-Path $TargetDir "bin\nsh.exe"
  $verOut = (& $nshExe --version 2>&1) -join "`n"
  Write-Output "nsh --version => $verOut"
  if ($verOut -notmatch [regex]::Escape($Version)) { throw "nsh version mismatch: expected $Version, got $verOut" }
  if ($Commit -and ($verOut -notmatch [regex]::Escape($Commit))) { throw "nsh commit mismatch: expected $Commit, got $verOut" }

  $compOut = (& $nshExe component list 2>&1) -join "`n"
  Write-Output "nsh component list:`n$compOut"
  if ($compOut -notmatch "windows-linker\s+installed") {
    throw "windows-linker component not reported as installed by nsh component list"
  }

  $binDir = Join-Path $TargetDir "bin"
  if ($env:GITHUB_PATH) {
    Add-Content -LiteralPath $env:GITHUB_PATH -Value $binDir -Encoding UTF8
  }
  $env:PATH = "$binDir;$env:PATH"
  Write-Output "NSH $Version ($Commit) and windows-linker installed and verified in $TargetDir"
} finally {
  Remove-Item -LiteralPath $work -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue
}
