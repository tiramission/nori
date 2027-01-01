<#
.SYNOPSIS
  Real MSIX install -> in-app self-update -> automatic restart end-to-end test.

.DESCRIPTION
  Signs two throwaway MSIX fixtures (old/new versions built from this checkout) with an
  ephemeral "CN=Nori" code-signing certificate (CurrentUser stores only; never touches
  release or local dev certificates), installs the old fixture per-user, launches it via
  shell:AppsFolder with a file-based E2E update spec in its package LocalCache data dir,
  serves a signed latest.json + new MSIX over 127.0.0.1, and verifies that Windows updates
  the installed package and automatically relaunches the app reporting the new version.

  Also runs a negative case where the signed manifest points at an invalid MSIX and verifies
  the updater reports an error to the UI instead of remaining stuck in "applying".

  Requires: Windows 10/11, Node.js, an Ed25519 release signing key matching keys/release.pub
  (local default: ~/.nsh-keys/nori-release.secret, or NORI_UPDATE_SIGNING_KEY in CI).

  -SkipPackageBuild reuses previously built fixtures in <WorkDir>/pkgOld and <WorkDir>/pkgNew.
#>
[CmdletBinding()]
param(
  [string]$RepoRoot = (Split-Path -Parent $PSScriptRoot),
  [string]$VersionOld = "0.2.101",
  [string]$VersionNew = "0.2.102",
  [string]$WorkDir = "C:\dev\nori-msix-update-e2e",
  [int]$Port = 18793,
  [string]$KeyFile = "",
  [string]$PfxPath = "",
  [string]$CerPath = "",
  [string]$MsixPassword = "",
  [switch]$SkipPackageBuild
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$RepoRoot = (Resolve-Path -LiteralPath $RepoRoot).Path
$WorkDir = [System.IO.Path]::GetFullPath($WorkDir)
$tempKeyPath = ""
if (-not $KeyFile) {
  if ($env:NORI_UPDATE_SIGNING_KEY) {
    $keyMaterial = $env:NORI_UPDATE_SIGNING_KEY.Trim()
    if (Test-Path -LiteralPath $keyMaterial) {
      $KeyFile = (Resolve-Path -LiteralPath $keyMaterial).Path
    } else {
      $KeyFile = Join-Path $env:TEMP ("nori-msix-e2e-key-" + [guid]::NewGuid().ToString("N") + ".secret")
      $tempKeyPath = $KeyFile
      [System.IO.File]::WriteAllText($KeyFile, $keyMaterial, (New-Object System.Text.UTF8Encoding($false)))
    }
  } else {
    $KeyFile = Join-Path $env:USERPROFILE ".nsh-keys\nori-release.secret"
  }
}
if (-not (Test-Path -LiteralPath $KeyFile)) { throw "Release signing key file missing: $KeyFile" }

$currentPrincipal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $currentPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "MSIX E2E requires an elevated session: Windows App Installer only trusts certificates in LocalMachine\TrustedPeople. Run from an elevated PowerShell or a GitHub Actions windows-latest runner."
}

# Preserve fixture packages when -SkipPackageBuild, otherwise start clean.
if (Test-Path -LiteralPath $WorkDir) {
  if ($SkipPackageBuild) {
    $stashed = @()
    foreach ($sub in @("pkgOld", "pkgNew")) {
      $src = Join-Path $WorkDir $sub
      if (Test-Path -LiteralPath $src) {
        $tmp = Join-Path $env:TEMP ("nori-msix-e2e-keep-" + $sub + "-" + [guid]::NewGuid().ToString("N"))
        Move-Item -LiteralPath $src -Destination $tmp -Force
        $stashed += @{ Sub = $sub; Tmp = $tmp }
      }
    }
    Remove-Item -LiteralPath $WorkDir -Recurse -Force -Confirm:$false
    New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
    foreach ($s in $stashed) { Move-Item -LiteralPath $s.Tmp -Destination (Join-Path $WorkDir $s.Sub) -Force }
  } else {
    Remove-Item -LiteralPath $WorkDir -Recurse -Force -Confirm:$false
    New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
  }
} else {
  New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
}

$nshJson = Get-Content -LiteralPath (Join-Path $RepoRoot "nsh.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$product = [string]$nshJson.name
if (-not $product) { $product = "Nori" }
$identityName = [string]$nshJson.windows.identityName
if (-not $identityName) { $identityName = [string]$nshJson.id }
$appId = [string]$nshJson.id

$httpDir = Join-Path $WorkDir "http"
New-Item -ItemType Directory -Force -Path $httpDir | Out-Null

$generatedCertThumb = ""
$importedTrustThumb = ""
$installedPkgFullName = ""
$installedPFN = ""
$testProcesses = New-Object System.Collections.ArrayList

function Write-Utf8NoBom([string]$path, [string]$text) {
  [System.IO.File]::WriteAllText($path, $text, (New-Object System.Text.UTF8Encoding($false)))
}

function Read-JsonIfExists([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  try {
    $txt = Get-Content -LiteralPath $path -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($txt)) { return $null }
    return ($txt | ConvertFrom-Json)
  } catch { return $null }
}

function Wait-ForCondition([scriptblock]$cond, [int]$timeoutSec, [string]$what) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt $timeoutSec) {
    try {
      $r = & $cond
      if ($r) { return $r }
    } catch {}
    Start-Sleep -Milliseconds 400
  }
  throw "Timed out after ${timeoutSec}s waiting for: $what"
}

function Get-TestNoriProcesses {
  $procs = @(Get-Process -Name $product -ErrorAction SilentlyContinue)
  return @($procs | Where-Object {
    try {
      $p = $_.Path
      if (-not $p) { return $false }
      return ($p -like "*\WindowsApps\${product}_${VersionOld}_*" -or $p -like "*\WindowsApps\${product}_${VersionNew}_*")
    } catch { return $false }
  })
}

function Stop-TestProcesses {
  foreach ($p in @(Get-TestNoriProcesses)) {
    try {
      $p.CloseMainWindow() | Out-Null
    } catch {}
  }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.ElapsedMilliseconds -lt 3000 -and @(Get-TestNoriProcesses).Count -gt 0) { Start-Sleep -Milliseconds 200 }
  foreach ($p in @(Get-TestNoriProcesses)) {
    try { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } catch {}
  }
}

function Get-InstalledFixturePackage([string]$version) {
  $pkgs = @(Get-AppxPackage -Name $identityName -ErrorAction SilentlyContinue)
  return @($pkgs | Where-Object { $_.Version -like "$version.*" } | Sort-Object Version -Descending) | Select-Object -First 1
}

function Get-AnyFixturePackage {
  $pkgs = @(Get-AppxPackage -Name $identityName -ErrorAction SilentlyContinue)
  return @($pkgs | Where-Object { $_.Version -like "$VersionOld.*" -or $_.Version -like "$VersionNew.*" }) | Sort-Object Version -Descending | Select-Object -First 1
}

function Uninstall-FixturePackage {
  foreach ($pkg in @(Get-AppxPackage -Name $identityName -ErrorAction SilentlyContinue)) {
    if ($pkg.Version -like "$VersionOld.*" -or $pkg.Version -like "$VersionNew.*") {
      try { Remove-AppxPackage -Package $pkg.PackageFullName -ErrorAction Stop } catch {
        try { Remove-AppxPackage -Package $pkg.PackageFullName -PreserveApplicationData:$false -ErrorAction Stop } catch {}
      }
    }
  }
  if ($installedPFN) {
    $dataRoot = Join-Path $env:LOCALAPPDATA "Packages\$installedPFN"
    if (Test-Path -LiteralPath $dataRoot) { Remove-Item -LiteralPath $dataRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Write-E2eSpec([string]$manifestUrl, [string]$markerPath, [string]$errPath, [string]$tracePath) {
  $spec = [ordered]@{
    manifestUrl = $manifestUrl
    autoApply = $true
    markerPath = $markerPath
    errorReportPath = $errPath
    tracePath = $tracePath
    exitAfterMarker = $false
  }
  $dir = Join-Path $env:LOCALAPPDATA "Packages\$installedPFN\LocalCache\Roaming\Nori"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  Write-Utf8NoBom (Join-Path $dir "e2e-update.json") ($spec | ConvertTo-Json -Depth 5)
  return $dir
}

function Get-AppUserModelId($pkg) {
  $manifest = Get-AppxPackageManifest -Package $pkg.PackageFullName
  $apps = @($manifest.Package.Applications.Application)
  if ($apps.Count -eq 0) { throw "MSIX manifest has no Application entries" }
  $id = [string]$apps[0].Id
  return "$($pkg.PackageFamilyName)!$id"
}

function Collect-Diagnostics([string]$label) {
  try {
    $diagDir = Join-Path $WorkDir "diagnostics"
    New-Item -ItemType Directory -Force -Path $diagDir | Out-Null
    $lines = New-Object System.Collections.ArrayList
    [void]$lines.Add("=== label: $label ===")
    [void]$lines.Add("time: $((Get-Date).ToUniversalTime().ToString('o'))")
    try {
      $pkgs = @(Get-AppxPackage -Name $identityName -ErrorAction SilentlyContinue)
      foreach ($p in $pkgs) { [void]$lines.Add("package: $($p.PackageFullName) status=$($p.Status) install=$($p.InstallLocation)") }
      if ($pkgs.Count -eq 0) { [void]$lines.Add("package: <none>") }
    } catch { [void]$lines.Add("package error: $($_.Exception.Message)") }
    try {
      $procs = @(Get-Process -Name $product -ErrorAction SilentlyContinue)
      foreach ($p in $procs) {
        $path = try { $p.Path } catch { "<unknown>" }
        [void]$lines.Add("process: pid=$($p.Id) path=$path started=$($p.StartTime.ToUniversalTime().ToString('o'))")
      }
      if ($procs.Count -eq 0) { [void]$lines.Add("process: <none>") }
    } catch { [void]$lines.Add("process error: $($_.Exception.Message)") }
    foreach ($f in @("positive-marker.json","negative-marker.json","positive-error.txt","negative-error.txt")) {
      $fp = Join-Path $WorkDir $f
      if (Test-Path -LiteralPath $fp) { [void]$lines.Add("--- $f ---"); [void]$lines.Add((Get-Content -LiteralPath $fp -Raw -Encoding UTF8)) }
    }
    $logDst = Join-Path $diagDir "logs-$label"
    if (Test-Path -LiteralPath $logDst) { Remove-Item -LiteralPath $logDst -Recurse -Force -ErrorAction SilentlyContinue }
    if ($installedPFN) {
      $logSrc = Join-Path $env:LOCALAPPDATA "Packages\$installedPFN\LocalCache\Local\Nori\logs"
      if (Test-Path -LiteralPath $logSrc) {
        Copy-Item -LiteralPath $logSrc -Destination $logDst -Recurse -Force -ErrorAction SilentlyContinue
        foreach ($lf in Get-ChildItem -LiteralPath $logDst -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 3) {
          [void]$lines.Add("--- log $($lf.Name) (tail) ---")
          [void]$lines.Add((Get-Content -LiteralPath $lf.FullName -Tail 120 -Encoding UTF8 -ErrorAction SilentlyContinue | Out-String))
        }
      } else { [void]$lines.Add("logs dir missing: $logSrc") }
    }
    $diagFile = Join-Path $diagDir "$label.txt"
    Write-Utf8NoBom $diagFile (($lines | ForEach-Object { "$_" }) -join "`n")
    Write-Output "DIAGNOSTICS=$diagFile"
  } catch {
    Write-Warning "Collect-Diagnostics failed: $($_.Exception.Message)"
  }
}

function Launch-PackagedApp([string]$aumid) {
  Start-Process -FilePath "explorer.exe" -ArgumentList "shell:AppsFolder\$aumid" | Out-Null
}

$results = New-Object System.Collections.ArrayList
function Add-Result([string]$name, [bool]$ok, [string]$detail) {
  [void]$results.Add([pscustomobject]@{ case = $name; ok = $ok; detail = $detail })
  if ($ok) { Write-Output "PASS [$name]: $detail" } else { Write-Warning "FAIL [$name]: $detail" }
}

$serverProc = $null
try {
  # -------------------------------------------------------------------------
  # Signing material: use caller-provided PFX or an ephemeral test certificate.
  # -------------------------------------------------------------------------
  if (-not $PfxPath) {
    if (-not $MsixPassword) {
      $bytes = New-Object byte[] 18
      [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
      $MsixPassword = [Convert]::ToBase64String($bytes)
    }
    $notBefore = (Get-Date).AddMinutes(-5)
    $notAfter = (Get-Date).AddDays(2)
    $rsa = [System.Security.Cryptography.RSA]::Create(2048)
    try {
      $req = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
        "CN=Nori",
        $rsa,
        [System.Security.Cryptography.HashAlgorithmName]::SHA256,
        [System.Security.Cryptography.RSASignaturePadding]::Pkcs1
      )
      $req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false, $false, 0, $true))
      $req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new([System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature, $true))
      $ekuOids = [System.Security.Cryptography.OidCollection]::new()
      [void]$ekuOids.Add([System.Security.Cryptography.Oid]::new("1.3.6.1.5.5.7.3.3"))
      $req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($ekuOids, $false))
      $cert = $req.CreateSelfSigned($notBefore, $notAfter)
      $generatedCertThumb = $cert.Thumbprint
      $PfxPath = Join-Path $WorkDir "msix-test-signing.pfx"
      $CerPath = Join-Path $WorkDir "msix-test-signing.cer"
      [System.IO.File]::WriteAllBytes($PfxPath, $cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Pfx, $MsixPassword))
      [System.IO.File]::WriteAllBytes($CerPath, $cert.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert))
    } finally {
      $rsa.Dispose()
    }
    Write-Output "Generated ephemeral CN=Nori test signing certificate (thumbprint $generatedCertThumb)"
  } else {
    if (-not $CerPath) { throw "-CerPath is required when -PfxPath is given" }
    if (-not (Test-Path -LiteralPath $PfxPath)) { throw "PFX not found: $PfxPath" }
    if (-not (Test-Path -LiteralPath $CerPath)) { throw "CER not found: $CerPath" }
  }

  # -------------------------------------------------------------------------
  # Build old/new MSIX fixtures (skip with -SkipPackageBuild).
  # -------------------------------------------------------------------------
  $pkgOldDir = Join-Path $WorkDir "pkgOld"
  $pkgNewDir = Join-Path $WorkDir "pkgNew"
  $buildScript = Join-Path $PSScriptRoot "build-windows.ps1"
  if (-not $SkipPackageBuild) {
    Write-Output "=== Building old MSIX fixture $VersionOld ==="
    & $buildScript -RepoRoot $RepoRoot -Version $VersionOld -Build 1 -SkipInstallerCompile -OutDir $pkgOldDir -PfxPath $PfxPath -CerPath $CerPath -MsixPassword $MsixPassword
    if (-not (Test-Path -LiteralPath (Join-Path $pkgOldDir "$product-$VersionOld-windows-x86_64.msix"))) { throw "Old MSIX fixture was not produced" }
    Write-Output "=== Building new MSIX fixture $VersionNew ==="
    & $buildScript -RepoRoot $RepoRoot -Version $VersionNew -Build 1 -SkipInstallerCompile -OutDir $pkgNewDir -PfxPath $PfxPath -CerPath $CerPath -MsixPassword $MsixPassword
    if (-not (Test-Path -LiteralPath (Join-Path $pkgNewDir "$product-$VersionNew-windows-x86_64.msix"))) { throw "New MSIX fixture was not produced" }
  }
  $oldMsix = Join-Path $pkgOldDir "$product-$VersionOld-windows-x86_64.msix"
  $newMsix = Join-Path $pkgNewDir "$product-$VersionNew-windows-x86_64.msix"
  if (-not (Test-Path -LiteralPath $oldMsix)) { throw "Missing old MSIX fixture: $oldMsix" }
  if (-not (Test-Path -LiteralPath $newMsix)) { throw "Missing new MSIX fixture: $newMsix" }

  # -------------------------------------------------------------------------
  # Prepare signed update manifest + localhost HTTP server.
  # -------------------------------------------------------------------------
  $newName = "$product-$VersionNew-windows-x86_64.msix"
  Copy-Item -LiteralPath $newMsix -Destination (Join-Path $httpDir $newName) -Force
  & node (Join-Path $RepoRoot "scripts\make-manifest.mjs") `
    "--version=$VersionNew" `
    "--base-url=http://127.0.0.1:$Port" `
    "--assets-dir=$httpDir" `
    "--out-dir=$httpDir" `
    "--key-file=$KeyFile" `
    "--portable-name=$newName" `
    "--inno-name=$newName" `
    "--msix-name=$newName" `
    "--pub-file=$(Join-Path $RepoRoot 'keys\release.pub')"
  if ($LASTEXITCODE -ne 0) { throw "make-manifest.mjs failed" }

  # Bad manifest for negative case: correctly signed + matching SHA256, but not an MSIX.
  $badName = "$product-$VersionNew-bad.msix"
  $badPath = Join-Path $httpDir $badName
  Write-Utf8NoBom $badPath "this is not a valid msix package"
  $badHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $badPath).Hash.ToLowerInvariant()
  $badSize = (Get-Item -LiteralPath $badPath).Length
  $badManifest = [ordered]@{
    version = $VersionNew
    channel = "stable"
    publishedAt = (Get-Date).ToUniversalTime().ToString("o")
    notes = "Invalid MSIX negative E2E case"
    assets = [ordered]@{
      portable = [ordered]@{ url = "http://127.0.0.1:$Port/$badName"; sha256 = $badHash; size = $badSize }
      inno = [ordered]@{ url = "http://127.0.0.1:$Port/$badName"; sha256 = $badHash; size = $badSize }
      msix = [ordered]@{ url = "http://127.0.0.1:$Port/$badName"; sha256 = $badHash; size = $badSize }
    }
  }
  $badJsonPath = Join-Path $httpDir "latest-bad.json"
  Write-Utf8NoBom $badJsonPath ($badManifest | ConvertTo-Json -Depth 8 -Compress)
  & node (Join-Path $RepoRoot "scripts\make-manifest.mjs") "--sign-file=$badJsonPath" "--key-file=$KeyFile" "--pub-file=$(Join-Path $RepoRoot 'keys\release.pub')"
  if ($LASTEXITCODE -ne 0) { throw "Signing latest-bad.json failed" }

  $serverCode = @'
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(process.argv[2]);
const port = parseInt(process.argv[3], 10);
const mime = { ".json": "application/json", ".sig": "text/plain", ".msix": "application/octet-stream" };
http.createServer((req, res) => {
  try {
    const u = new URL(req.url, "http://127.0.0.1");
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, "");
    const fp = path.resolve(root, rel);
    if (!fp.startsWith(root)) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(fp) || !fs.statSync(fp).isFile()) { res.writeHead(404); res.end("not found"); return; }
    const st = fs.statSync(fp);
    res.writeHead(200, { "Content-Type": mime[path.extname(fp)] || "application/octet-stream", "Content-Length": st.size });
    fs.createReadStream(fp).pipe(res);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
}).listen(port, "127.0.0.1", () => console.log("listening on " + port));
'@
  $serverScript = Join-Path $WorkDir "server.cjs"
  Write-Utf8NoBom $serverScript $serverCode
  $srvPsi = [System.Diagnostics.ProcessStartInfo]::new()
  $srvPsi.FileName = "node"
  $srvPsi.UseShellExecute = $false
  $srvPsi.CreateNoWindow = $true
  [void]$srvPsi.ArgumentList.Add($serverScript)
  [void]$srvPsi.ArgumentList.Add($httpDir)
  [void]$srvPsi.ArgumentList.Add("$Port")
  $serverProc = [System.Diagnostics.Process]::Start($srvPsi)
  $null = Wait-ForCondition { (Invoke-WebRequest -Uri "http://127.0.0.1:$Port/latest.json" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } 15 "local HTTP server ready"

  # -------------------------------------------------------------------------
  # Trust only the ephemeral certificate in LocalMachine\TrustedPeople. Windows App
  # Installer only checks the machine store, not per-user stores; the entry is removed
  # in finally. The signing certificate is an end-entity code-signing cert, so it must
  # not be added to any Root store.
  $certObj = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($CerPath)
  if ($certObj.Subject -ne "CN=Nori") { throw "MSIX test certificate subject must be CN=Nori, got: $($certObj.Subject)" }
  $existingTrust = Get-ChildItem "Cert:\LocalMachine\TrustedPeople" -ErrorAction SilentlyContinue | Where-Object { $_.Thumbprint -eq $certObj.Thumbprint }
  if (-not $existingTrust) {
    Import-Certificate -FilePath $CerPath -CertStoreLocation "Cert:\LocalMachine\TrustedPeople" | Out-Null
    $importedTrustThumb = $certObj.Thumbprint
    Write-Output "Imported test certificate into LocalMachine\TrustedPeople (thumbprint $($certObj.Thumbprint))"
  }

  # Ensure no leftover fixture from a crashed earlier run.
  Uninstall-FixturePackage
  Stop-TestProcesses

  # -------------------------------------------------------------------------
  # Case 1: real install old -> in-app update to new -> automatic restart.
  # -------------------------------------------------------------------------
  try {
    Add-AppxPackage -Path $oldMsix -ErrorAction Stop
    $pkgOld = Get-InstalledFixturePackage $VersionOld
    if (-not $pkgOld) { throw "Old MSIX fixture was installed but package $identityName $VersionOld.* was not found" }
    $installedPkgFullName = $pkgOld.PackageFullName
    $installedPFN = $pkgOld.PackageFamilyName
    $aumid = Get-AppUserModelId $pkgOld
    Write-Output "Installed old fixture: $($pkgOld.PackageFullName) (PFN=$installedPFN, AUMID=$aumid)"

    $marker = Join-Path $WorkDir "positive-marker.json"
    $err = Join-Path $WorkDir "positive-error.txt"
    $trace = Join-Path $WorkDir "positive-trace.txt"
    $dataDir = Write-E2eSpec "http://127.0.0.1:$Port/latest.json" $marker $err $trace
    Write-Output "Wrote update E2E spec to $dataDir"

    $launchAt = Get-Date
    Launch-PackagedApp $aumid
    $oldMarker = Wait-ForCondition {
      $j = Read-JsonIfExists $marker
      if ($j -and $j.version -eq $VersionOld) { return $j }
      return $null
    } 90 "old fixture startup marker (version $VersionOld)"

    $newMarker = Wait-ForCondition {
      if (Test-Path -LiteralPath $err) {
        $msg = (Get-Content -LiteralPath $err -Raw -Encoding UTF8 -ErrorAction SilentlyContinue)
        if ($msg) { throw "Updater reported error instead of updating: $msg" }
      }
      $j = Read-JsonIfExists $marker
      if ($j -and $j.version -eq $VersionNew) { return $j }
      return $null
    } 180 "new fixture marker after automatic restart (version $VersionNew)"

    $pkgNew = Wait-ForCondition { Get-InstalledFixturePackage $VersionNew } 30 "installed package version $VersionNew.*"
    $newProcAlive = @(Get-TestNoriProcesses | Where-Object { $_.Id -eq [int]$newMarker.pid })
    $ok = (
      ($newMarker.version -eq $VersionNew) -and
      ($newMarker.msix -eq $true) -and
      ($newMarker.pid -ne $oldMarker.pid) -and
      ($pkgNew.Version -like "$VersionNew.*") -and
      (-not (Test-Path -LiteralPath $err))
    )
    Add-Result "msix-install-self-update-restart" ([bool]$ok) "old=$($oldMarker.version) pid=$($oldMarker.pid) -> new=$($newMarker.version) pid=$($newMarker.pid); package=$($pkgNew.PackageFullName) ($($pkgNew.Version)); automatic relaunch observed"
  } catch {
    Collect-Diagnostics "positive-failure"
    Add-Result "msix-install-self-update-restart" $false $_.Exception.Message
  } finally {
    Stop-TestProcesses
  }

  # -------------------------------------------------------------------------
  # Case 2: invalid MSIX must surface an error, not hang in "applying" forever.
  # -------------------------------------------------------------------------
  try {
    Uninstall-FixturePackage
    Stop-TestProcesses
    Start-Sleep -Milliseconds 600
    Add-AppxPackage -Path $oldMsix -ErrorAction Stop
    $pkgOld2 = Get-InstalledFixturePackage $VersionOld
    if (-not $pkgOld2) { throw "Old MSIX fixture reinstall failed" }
    $installedPkgFullName = $pkgOld2.PackageFullName
    $installedPFN = $pkgOld2.PackageFamilyName
    $aumid2 = Get-AppUserModelId $pkgOld2

    $marker2 = Join-Path $WorkDir "negative-marker.json"
    $err2 = Join-Path $WorkDir "negative-error.txt"
    $trace2 = Join-Path $WorkDir "negative-trace.txt"
    $dataDir2 = Write-E2eSpec "http://127.0.0.1:$Port/latest-bad.json" $marker2 $err2 $trace2
    Launch-PackagedApp $aumid2
    $oldMarker2 = Wait-ForCondition {
      $j = Read-JsonIfExists $marker2
      if ($j -and $j.version -eq $VersionOld) { return $j }
      return $null
    } 90 "old fixture startup marker (negative case)"
    $errText = Wait-ForCondition {
      if (Test-Path -LiteralPath $err2) {
        $txt = Get-Content -LiteralPath $err2 -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
        if ($txt -and $txt.Trim()) { return $txt.Trim() }
      }
      return $null
    } 60 "updater error report for invalid MSIX"
    $stillOld = Get-InstalledFixturePackage $VersionOld
    # Old process may be in the middle of a force-shutdown/restart cycle right after the error is
    # written; allow up to 5s for the app (old version) to be running again before asserting.
    $aliveAny = @()
    $aliveSw = [Diagnostics.Stopwatch]::StartNew()
    while ($aliveSw.Elapsed.TotalSeconds -lt 5) {
      $aliveAny = @(Get-TestNoriProcesses)
      if ($aliveAny.Count -gt 0) { break }
      Start-Sleep -Milliseconds 300
    }
    $allAlive = @($aliveAny)
    $aliveOld = @($allAlive | Where-Object { $_.Id -eq [int]$oldMarker2.pid })
    $marker2Now = Read-JsonIfExists $marker2
    $aliveNewPid = if ($marker2Now) { @($allAlive | Where-Object { $_.Id -eq [int]$marker2Now.pid }).Count } else { 0 }
    $mentionsMsix = ($errText -match "MSIX|更新包|更新失败|0x8")
    # After a rejected update the contract is "error surfaced, old version intact, app usable";
    # the running process may be a relaunched instance with a new PID.
    $ok2 = ($mentionsMsix -and $stillOld -and ($allAlive.Count -gt 0))
    $diagDetail = "error report: $($errText.Substring(0, [Math]::Min(220, $errText.Length))); still installed=$($stillOld.Version); samePidAlive=$($aliveOld.Count -ge 1); anyFixtureProcesses=$($allAlive.Count); markerPid=$($oldMarker2.pid); markerNowPid=$(if ($marker2Now) { $marker2Now.pid } else { 'none' })"
    if (-not $ok2) { Collect-Diagnostics "negative-failure" }
    Add-Result "msix-invalid-package-error-not-hanging" ([bool]$ok2) $diagDetail
  } catch {
    Collect-Diagnostics "negative-failure"
    Add-Result "msix-invalid-package-error-not-hanging" $false $_.Exception.Message
  } finally {
    Stop-TestProcesses
  }
} finally {
  if ($serverProc) {
    try { Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue } catch {}
  }
  try { Uninstall-FixturePackage } catch {}
  try { Stop-TestProcesses } catch {}
  if ($importedTrustThumb) {
    try { Remove-Item -LiteralPath "Cert:\LocalMachine\TrustedPeople\$importedTrustThumb" -Force -ErrorAction SilentlyContinue } catch {}
  }
  if ($generatedCertThumb) {
    try { Remove-Item -LiteralPath "Cert:\CurrentUser\My\$generatedCertThumb" -Force -ErrorAction SilentlyContinue } catch {}
  }
  if ($tempKeyPath -and (Test-Path -LiteralPath $tempKeyPath)) {
    try { Remove-Item -LiteralPath $tempKeyPath -Force -ErrorAction SilentlyContinue } catch {}
  }
}

# Optional: script leaves diagnostic logs in WorkDir; summary JSON consumed by CI.
$summary = [ordered]@{
  versionOld = $VersionOld
  versionNew = $VersionNew
  results = @($results)
  ok = (@($results | Where-Object { -not $_.ok }).Count -eq 0)
}
$summaryPath = Join-Path $WorkDir "msix-update-e2e-results.json"
Write-Utf8NoBom $summaryPath ($summary | ConvertTo-Json -Depth 8)
Write-Output "RESULTS_JSON=$summaryPath"

$failed = @($results | Where-Object { -not $_.ok })
if ($failed.Count -gt 0) {
  throw "MSIX update E2E failed: $($failed.Count) case(s) failed"
}
Write-Output "MSIX_UPDATE_E2E_PASS"
exit 0
