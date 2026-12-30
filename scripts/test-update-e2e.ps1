<#
.SYNOPSIS
  Local end-to-end self-update tests over http://127.0.0.1 for Nori portable channel.

  Runs 5 real scenarios using two locally packaged versions (0.1.0 and 0.1.1):
    1. Positive: portable 0.1.0 -> 0.1.1, verifies signature + SHA256, hidden swap helper updates files,
       restarts as 0.1.1, preserves portable.flag and data/ byte-for-byte.
    2. Tampered package negative: flips 1 byte inside the zip (manifest sha256 = original valid zip),
       client rejects with SHA256 mismatch, original 0.1.0 keeps running intact.
    3. Forged signature negative: valid manifest JSON signed with a random attacker key,
       client rejects with Ed25519 verification failure, original 0.1.0 keeps running intact.
    4. Simulated copy failure rollback: NORI_UPDATE_SIMULATE_COPY_FAIL=1 triggers backup rollback,
       restarts original 0.1.0 with Nori.exe hash unchanged and data/ preserved.
    5. Mirror fallback positive: primary manifest URL 404s, client falls back to mirror URL and updates.

  Uses ProcessStartInfo with UseShellExecute=false (no shell windows, no UAC, no global SendKeys,
  no mutation of our own PowerShell environment). Stops the local HTTP server and cleans test processes on exit.
#>
[CmdletBinding()]
param(
  [string]$RepoRoot = (Split-Path -Parent $PSScriptRoot),
  [string]$Version010 = "0.1.0",
  [string]$Version011 = "0.1.1",
  [string]$WorkDir = "C:\dev\nori-update-e2e",
  [int]$Port = 18791,
  [string]$KeyFile = (Join-Path $env:USERPROFILE ".nsh-keys\nori-release.secret"),
  [switch]$SkipPackageBuild
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

if (-not (Test-Path -LiteralPath $KeyFile)) { throw "Signing key file missing: $KeyFile" }
$RepoRoot = (Resolve-Path -LiteralPath $RepoRoot).Path
$WorkDir = [System.IO.Path]::GetFullPath($WorkDir)
if (Test-Path -LiteralPath $WorkDir) {
  $stashed = @()
  if ($SkipPackageBuild) {
    foreach ($sub in @("pkg010", "pkg011")) {
      $src = Join-Path $WorkDir $sub
      if (Test-Path -LiteralPath $src) {
        $tmp = Join-Path $env:TEMP ("nori-e2e-keep-" + $sub + "-" + [guid]::NewGuid().ToString("N"))
        Move-Item -LiteralPath $src -Destination $tmp -Force
        $stashed += @{ Sub = $sub; Tmp = $tmp }
      }
    }
  }
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -Confirm:$false
  New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
  foreach ($s in $stashed) {
    Move-Item -LiteralPath $s.Tmp -Destination (Join-Path $WorkDir $s.Sub) -Force
  }
} else {
  New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null
}

$httpDir = Join-Path $WorkDir "http"
New-Item -ItemType Directory -Force -Path $httpDir | Out-Null

function Get-ChildNoriProcesses([string]$underDir) {
  $procs = @(Get-Process -Name "Nori" -ErrorAction SilentlyContinue)
  $fullDir = [System.IO.Path]::GetFullPath($underDir)
  return @($procs | Where-Object { $_.Path -and ([System.IO.Path]::GetFullPath($_.Path).StartsWith($fullDir, [System.StringComparison]::OrdinalIgnoreCase)) })
}

function Stop-TrackedProcess($proc, [int]$waitMs = 4000) {
  if ($null -eq $proc) { return }
  $alive = Get-Process -Id $proc.Id -ErrorAction SilentlyContinue
  if ($alive) {
    try { $null = $alive.CloseMainWindow() } catch {}
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.ElapsedMilliseconds -lt $waitMs) {
      if (-not (Get-Process -Id $proc.Id -ErrorAction SilentlyContinue)) { return }
      Start-Sleep -Milliseconds 150
    }
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  }
}

function Start-NoriTestProcess {
  param([string]$ExePath, [hashtable]$EnvMap)
  $psi = [System.Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = $ExePath
  $psi.WorkingDirectory = Split-Path -Parent $ExePath
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  # Clean inherited NORI_* variables so cases cannot leak settings into one another.
  foreach ($k in @($psi.EnvironmentVariables.Keys)) {
    if ($k -like "NORI_*") { $psi.EnvironmentVariables.Remove($k) | Out-Null }
  }
  foreach ($k in $EnvMap.Keys) {
    if ($null -ne $EnvMap[$k]) { $psi.EnvironmentVariables[$k] = [string]$EnvMap[$k] }
  }
  # Belt-and-suspenders per-app isolated APPDATA/LOCALAPPDATA (portable mode uses sibling data/ anyway,
  # and helper-restarted processes inherit these isolated env vars).
  $hashSuffix = [System.Math]::Abs($psi.FileName.GetHashCode()).ToString("x")
  $isoRoot = Join-Path $WorkDir ("isolated-env\" + $hashSuffix)
  $psi.EnvironmentVariables["APPDATA"] = (Join-Path $isoRoot "Roaming")
  $psi.EnvironmentVariables["LOCALAPPDATA"] = (Join-Path $isoRoot "Local")
  New-Item -ItemType Directory -Force -Path $psi.EnvironmentVariables["APPDATA"], $psi.EnvironmentVariables["LOCALAPPDATA"] | Out-Null
  $p = [System.Diagnostics.Process]::Start($psi)
  return $p
}

function Get-Sha256Hex([string]$path) {
  return (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash.ToLowerInvariant()
}

# 1. Build 0.1.0 and 0.1.1 portable zips sequentially (never run concurrent nsh/cargo builds).
$pkg010Dir = Join-Path $WorkDir "pkg010"
$pkg011Dir = Join-Path $WorkDir "pkg011"
if (-not $SkipPackageBuild) {
  Write-Output "=== Building portable 0.1.0 package ==="
  & (Join-Path $PSScriptRoot "build-windows.ps1") -RepoRoot $RepoRoot -Version $Version010 -OnlyPortable -OutDir $pkg010Dir
  Write-Output "=== Building portable 0.1.1 package ==="
  & (Join-Path $PSScriptRoot "build-windows.ps1") -RepoRoot $RepoRoot -Version $Version011 -OnlyPortable -OutDir $pkg011Dir
}

$zip010Name = "Nori-$Version010-windows-x86_64.zip"
$zip011Name = "Nori-$Version011-windows-x86_64.zip"
$zip010 = Join-Path $pkg010Dir $zip010Name
$zip011 = Join-Path $pkg011Dir $zip011Name
if (-not (Test-Path -LiteralPath $zip010)) { throw "Missing 0.1.0 zip: $zip010" }
if (-not (Test-Path -LiteralPath $zip011)) { throw "Missing 0.1.1 zip: $zip011" }

# Populate HTTP root for valid 0.1.1 update manifest (point all three channels at reachable URLs;
# portable channel only downloads assets.portable).
Copy-Item -LiteralPath $zip011 -Destination (Join-Path $httpDir $zip011Name) -Force
Copy-Item -LiteralPath $zip010 -Destination (Join-Path $httpDir $zip010Name) -Force

# Sign latest.json (0.1.1) into HTTP root using our release key (writes latest.json & latest.json.sig).
& node (Join-Path $RepoRoot "scripts\make-manifest.mjs") `
  "--version=$Version011" `
  "--base-url=http://127.0.0.1:$Port" `
  "--assets-dir=$httpDir" `
  "--out-dir=$httpDir" `
  "--key-file=$KeyFile" `
  "--inno-name=$zip011Name" `
  "--msix-name=$zip011Name" `
  "--pub-file=$(Join-Path $RepoRoot 'keys\release.pub')"
if ($LASTEXITCODE -ne 0) { throw "make-manifest.mjs failed" }

# Build tampered zip (1 byte flipped near end).
$tamperBytes = [System.IO.File]::ReadAllBytes((Join-Path $httpDir $zip011Name))
$tamperBytes[$tamperBytes.Length - 16] = $tamperBytes[$tamperBytes.Length - 16] -bxor 0x01
[System.IO.File]::WriteAllBytes((Join-Path $httpDir "tampered.zip"), $tamperBytes)

# Tampered manifest signed with real key, but sha256 claims the original (unmodified) zip.
$origZipHash = Get-Sha256Hex (Join-Path $httpDir $zip011Name)
$sizeOrig = (Get-Item -LiteralPath (Join-Path $httpDir $zip011Name)).Length
$tamperManifest = [ordered]@{
  version = $Version011
  channel = "stable"
  publishedAt = (Get-Date).ToUniversalTime().ToString("o")
  notes = "Tamper test"
  assets = [ordered]@{
    portable = [ordered]@{ url = "http://127.0.0.1:$Port/tampered.zip"; sha256 = $origZipHash; size = $sizeOrig }
    inno     = [ordered]@{ url = "http://127.0.0.1:$Port/tampered.zip"; sha256 = $origZipHash; size = $sizeOrig }
    msix     = [ordered]@{ url = "http://127.0.0.1:$Port/tampered.zip"; sha256 = $origZipHash; size = $sizeOrig }
  }
}
$tamperJsonPath = Join-Path $httpDir "latest-tamper.json"
[System.IO.File]::WriteAllText($tamperJsonPath, ($tamperManifest | ConvertTo-Json -Depth 8 -Compress), (New-Object System.Text.UTF8Encoding($false)))
& node (Join-Path $RepoRoot "scripts\make-manifest.mjs") "--sign-file=$tamperJsonPath" "--key-file=$KeyFile"
if ($LASTEXITCODE -ne 0) { throw "Signing latest-tamper.json failed" }

# Forged-signature manifest: valid manifest bytes (for 0.1.1) but signed with an attacker Ed25519 key.
Copy-Item -LiteralPath (Join-Path $httpDir "latest.json") -Destination (Join-Path $httpDir "latest-forged.json") -Force
$forgeNode = @'
const crypto = require("node:crypto");
const fs = require("node:fs");
const { privateKey } = crypto.generateKeyPairSync("ed25519");
const bytes = fs.readFileSync(process.argv[2]);
const sig = crypto.sign(null, bytes, privateKey).toString("base64");
fs.writeFileSync(process.argv[3], Buffer.from(sig, "utf8"));
'@
[System.IO.File]::WriteAllText((Join-Path $WorkDir "forge.cjs"), $forgeNode, (New-Object System.Text.UTF8Encoding($false)))
& node (Join-Path $WorkDir "forge.cjs") (Join-Path $httpDir "latest-forged.json") (Join-Path $httpDir "latest-forged.json.sig")
if ($LASTEXITCODE -ne 0) { throw "Forged sig generator failed" }

# Minimal loopback static HTTP server (node, bound strictly to 127.0.0.1).
$serverCode = @'
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(process.argv[2]);
const port = parseInt(process.argv[3], 10);
const mime = { ".json": "application/json", ".sig": "text/plain", ".zip": "application/zip", ".exe": "application/octet-stream", ".msix": "application/octet-stream" };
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
  } catch (e) {
    res.writeHead(500); res.end(String(e));
  }
}).listen(port, "127.0.0.1", () => console.log("listening on " + port));
'@
$serverScript = Join-Path $WorkDir "server.cjs"
[System.IO.File]::WriteAllText($serverScript, $serverCode, (New-Object System.Text.UTF8Encoding($false)))

$serverProc = $null
$trackedProcs = New-Object System.Collections.ArrayList
$results = New-Object System.Collections.ArrayList

function Add-Result([string]$name, [bool]$ok, [string]$detail) {
  [void]$results.Add([pscustomobject]@{ case = $name; ok = $ok; detail = $detail })
  if ($ok) { Write-Output "PASS [$name]: $detail" } else { Write-Warning "FAIL [$name]: $detail" }
}

function Extract-Portable([string]$destAppDir) {
  New-Item -ItemType Directory -Force -Path $destAppDir | Out-Null
  Expand-Archive -LiteralPath $zip010 -DestinationPath $destAppDir -Force
  if (-not (Test-Path -LiteralPath (Join-Path $destAppDir "portable.flag"))) { throw "Extracted portable missing portable.flag" }
  New-Item -ItemType Directory -Force -Path (Join-Path $destAppDir "data") | Out-Null
  [System.IO.File]::WriteAllText((Join-Path $destAppDir "data\config.json"), '{"fontSize": 18, "theme": "nori-midnight"}', (New-Object System.Text.UTF8Encoding($false)))
  [System.IO.File]::WriteAllText((Join-Path $destAppDir "data\e2e-sentinel.txt"), "user-data-must-survive-$([guid]::NewGuid().ToString('N'))", (New-Object System.Text.UTF8Encoding($false)))
  return @{
    exe = (Join-Path $destAppDir "Nori.exe")
    sentinelSha = (Get-Sha256Hex (Join-Path $destAppDir "data\e2e-sentinel.txt"))
    configSha = (Get-Sha256Hex (Join-Path $destAppDir "data\config.json"))
    exeSha = (Get-Sha256Hex (Join-Path $destAppDir "Nori.exe"))
  }
}

function Wait-ForCondition([scriptblock]$cond, [int]$timeoutSec, [string]$what) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalSeconds -lt $timeoutSec) {
    try {
      $r = & $cond
      if ($r) { return $r }
    } catch {}
    Start-Sleep -Milliseconds 300
  }
  throw "Timed out after ${timeoutSec}s waiting for: $what"
}

function Read-JsonIfExists([string]$p) {
  if (-not (Test-Path -LiteralPath $p)) { return $null }
  try {
    $txt = Get-Content -LiteralPath $p -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($txt)) { return $null }
    return ($txt | ConvertFrom-Json)
  } catch { return $null }
}

function Find-DoneJson([string]$appDir, [string]$version) {
  $hits = @(Get-ChildItem -Path $appDir -Filter "done.json" -Recurse -Force -ErrorAction SilentlyContinue | Where-Object { $_.FullName -like "*\v$version\*" })
  if ($hits.Count -gt 0) { return Read-JsonIfExists $hits[0].FullName }
  return $null
}

function New-EnvMap([string]$manifestUrl, [string]$markerPath, [string]$errPath) {
  $m = @{
    "NORI_UPDATE_MANIFEST_URL" = $manifestUrl
    "NORI_UPDATE_MIRROR_URL" = ""
    "NORI_UPDATE_AUTO_APPLY" = "1"
    "NORI_E2E_MARKER_PATH" = $markerPath
    "NORI_E2E_ERROR_REPORT_PATH" = $errPath
  }
  return $m
}

try {
  $srvPsi = [System.Diagnostics.ProcessStartInfo]::new()
  $srvPsi.FileName = "node"
  $srvPsi.UseShellExecute = $false
  $srvPsi.CreateNoWindow = $true
  [void]$srvPsi.ArgumentList.Add($serverScript)
  [void]$srvPsi.ArgumentList.Add($httpDir)
  [void]$srvPsi.ArgumentList.Add("$Port")
  $serverProc = [System.Diagnostics.Process]::Start($srvPsi)
  # Verify HTTP server is up.
  $null = Wait-ForCondition { (Invoke-WebRequest -Uri "http://127.0.0.1:$Port/latest.json" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } 15 "local HTTP server ready"

  # -------------------------------------------------------------------------
  # Case 1: Positive 0.1.0 -> 0.1.1 portable self-update
  # -------------------------------------------------------------------------
  try {
    $appDir = Join-Path $WorkDir "case-positive"
    $meta = Extract-Portable $appDir
    $marker = Join-Path $WorkDir "case-positive-marker.json"
    $err = Join-Path $WorkDir "case-positive-err.txt"
    $envMap = New-EnvMap "http://127.0.0.1:$Port/latest.json" $marker $err
    $p = Start-NoriTestProcess -ExePath $meta.exe -EnvMap $envMap
    [void]$trackedProcs.Add($p)

    $m011 = Wait-ForCondition {
      $j = Read-JsonIfExists $marker
      if ($j -and $j.version -eq $Version011) { return $j }
      return $null
    } 120 "marker reporting version $Version011"

    $done = Wait-ForCondition {
      $d = Find-DoneJson $appDir $Version011
      if ($d -and $d.ok) { return $d }
      return $null
    } 30 "done.json ok=true"

    $null = Wait-ForCondition { (Get-ChildNoriProcesses $appDir).Count -eq 0 } 20 "restarted updated process to exit after E2E marker"

    $assertOk = (
      ($m011.portable -eq $true) -and
      (Test-Path -LiteralPath (Join-Path $appDir "portable.flag")) -and
      ((Get-Sha256Hex (Join-Path $appDir "data\e2e-sentinel.txt")) -eq $meta.sentinelSha) -and
      ((Get-Sha256Hex (Join-Path $appDir "data\config.json")) -eq $meta.configSha) -and
      (-not (Test-Path -LiteralPath $err))
    )
    # Nori.exe runner binary can be byte-identical across --app-version builds (version lives in nsh/app.json);
    # verify swapped payload via app.json version + restarted process marker reporting 0.1.1.
    $appJsonVer = (Get-Content -LiteralPath (Join-Path $appDir "nsh\app.json") -Raw | ConvertFrom-Json).version
    $assertOk = $assertOk -and ($appJsonVer -eq $Version011)
    Add-Result "portable-0.1.0-to-0.1.1" $assertOk "marker.version=$($m011.version), app.json=$appJsonVer, done.ok=$($done.ok), portable.flag kept, data/ byte-identical, marker PID $($m011.pid) exited cleanly"
  } catch {
    Add-Result "portable-0.1.0-to-0.1.1" $false $_.Exception.Message
  }

  # -------------------------------------------------------------------------
  # Case 2: Tampered package (SHA256 mismatch) must be rejected, original intact
  # -------------------------------------------------------------------------
  try {
    $appDir = Join-Path $WorkDir "case-tamper"
    $meta = Extract-Portable $appDir
    $marker = Join-Path $WorkDir "case-tamper-marker.json"
    $err = Join-Path $WorkDir "case-tamper-err.txt"
    $envMap = New-EnvMap "http://127.0.0.1:$Port/latest-tamper.json" $marker $err
    $p = Start-NoriTestProcess -ExePath $meta.exe -EnvMap $envMap
    [void]$trackedProcs.Add($p)

    $errText = Wait-ForCondition {
      if (Test-Path -LiteralPath $err) {
        $t = Get-Content -LiteralPath $err -Raw -Encoding UTF8
        if ($t.Trim().Length -gt 0) { return $t }
      }
      return $null
    } 45 "SHA256 mismatch error report"

    Start-Sleep -Seconds 2
    $stillAlive = $null -ne (Get-Process -Id $p.Id -ErrorAction SilentlyContinue)
    $exeUnchanged = (Get-Sha256Hex $meta.exe) -eq $meta.exeSha
    $sentinelUnchanged = (Get-Sha256Hex (Join-Path $appDir "data\e2e-sentinel.txt")) -eq $meta.sentinelSha
    $ok = ($errText -like "*SHA256*") -and $stillAlive -and $exeUnchanged -and $sentinelUnchanged
    Add-Result "negative-tampered-zip-sha256" $ok "error='$($errText.Trim())', oldProcessAlive=$stillAlive, exeUnchanged=$exeUnchanged"
    Stop-TrackedProcess $p
  } catch {
    Add-Result "negative-tampered-zip-sha256" $false $_.Exception.Message
  }

  # -------------------------------------------------------------------------
  # Case 3: Forged signature must be rejected, original intact
  # -------------------------------------------------------------------------
  try {
    $appDir = Join-Path $WorkDir "case-forged"
    $meta = Extract-Portable $appDir
    $marker = Join-Path $WorkDir "case-forged-marker.json"
    $err = Join-Path $WorkDir "case-forged-err.txt"
    $envMap = New-EnvMap "http://127.0.0.1:$Port/latest-forged.json" $marker $err
    $p = Start-NoriTestProcess -ExePath $meta.exe -EnvMap $envMap
    [void]$trackedProcs.Add($p)

    $errText = Wait-ForCondition {
      if (Test-Path -LiteralPath $err) {
        $t = Get-Content -LiteralPath $err -Raw -Encoding UTF8
        if ($t.Trim().Length -gt 0) { return $t }
      }
      return $null
    } 45 "Ed25519 signature failure error report"

    Start-Sleep -Seconds 1
    $stillAlive = $null -ne (Get-Process -Id $p.Id -ErrorAction SilentlyContinue)
    $exeUnchanged = (Get-Sha256Hex $meta.exe) -eq $meta.exeSha
    $ok = ($errText -like "*签名*" -or $errText -like "*Ed25519*") -and $stillAlive -and $exeUnchanged
    Add-Result "negative-forged-signature" $ok "error='$($errText.Trim())', oldProcessAlive=$stillAlive, exeUnchanged=$exeUnchanged"
    Stop-TrackedProcess $p
  } catch {
    Add-Result "negative-forged-signature" $false $_.Exception.Message
  }

  # -------------------------------------------------------------------------
  # Case 4: Simulated copy failure -> automatic rollback to original 0.1.0
  # -------------------------------------------------------------------------
  try {
    $appDir = Join-Path $WorkDir "case-rollback"
    $meta = Extract-Portable $appDir
    $marker = Join-Path $WorkDir "case-rollback-marker.json"
    $err = Join-Path $WorkDir "case-rollback-err.txt"
    $envMap = New-EnvMap "http://127.0.0.1:$Port/latest.json" $marker $err
    $envMap["NORI_UPDATE_SIMULATE_COPY_FAIL"] = "1"
    $p = Start-NoriTestProcess -ExePath $meta.exe -EnvMap $envMap
    [void]$trackedProcs.Add($p)

    $done = Wait-ForCondition {
      $d = Find-DoneJson $appDir $Version011
      if ($d -and (-not $d.ok)) { return $d }
      return $null
    } 120 "rollback done.json with ok=false"

    $mRollback = Wait-ForCondition {
      $j = Read-JsonIfExists $marker
      if ($j -and $j.version -eq $Version010) { return $j }
      return $null
    } 45 "restarted rolled-back marker reporting $Version010"

    $null = Wait-ForCondition { (Get-ChildNoriProcesses $appDir).Count -eq 0 } 20 "rolled-back process to exit after marker"

    $exeRestored = (Get-Sha256Hex (Join-Path $appDir "Nori.exe")) -eq $meta.exeSha
    $appJsonRestored = ((Get-Content -LiteralPath (Join-Path $appDir "nsh\app.json") -Raw | ConvertFrom-Json).version -eq $Version010)
    $sentinelOk = (Get-Sha256Hex (Join-Path $appDir "data\e2e-sentinel.txt")) -eq $meta.sentinelSha
    $flagOk = Test-Path -LiteralPath (Join-Path $appDir "portable.flag")
    $ok = ($done.message -like "*回滚*" -or $done.message -like "*Simulated*") -and $exeRestored -and $appJsonRestored -and $sentinelOk -and $flagOk
    Add-Result "rollback-on-copy-failure" $ok "done.message='$($done.message)', version=$($mRollback.version), appJson=$Version010`:$appJsonRestored, exeRestored=$exeRestored, dataKept=$sentinelOk"
  } catch {
    Add-Result "rollback-on-copy-failure" $false $_.Exception.Message
  }

  # -------------------------------------------------------------------------
  # Case 5: Primary URL fails -> mirror URL fallback works
  # -------------------------------------------------------------------------
  try {
    $appDir = Join-Path $WorkDir "case-mirror"
    $meta = Extract-Portable $appDir
    $marker = Join-Path $WorkDir "case-mirror-marker.json"
    $err = Join-Path $WorkDir "case-mirror-err.txt"
    $envMap = New-EnvMap "http://127.0.0.1:$Port/does-not-exist.json" $marker $err
    $envMap["NORI_UPDATE_MIRROR_URL"] = "http://127.0.0.1:$Port/latest.json"
    $p = Start-NoriTestProcess -ExePath $meta.exe -EnvMap $envMap
    [void]$trackedProcs.Add($p)

    $mMirror = Wait-ForCondition {
      $j = Read-JsonIfExists $marker
      if ($j -and $j.version -eq $Version011) { return $j }
      return $null
    } 120 "mirror fallback update marker reporting $Version011"
    $null = Wait-ForCondition { (Get-ChildNoriProcesses $appDir).Count -eq 0 } 20 "mirror updated process to exit after marker"
    $ok = ($mMirror.version -eq $Version011) -and (Test-Path -LiteralPath (Join-Path $appDir "portable.flag"))
    Add-Result "mirror-fallback-positive" $ok "primary 404 fell back to mirror, updated version=$($mMirror.version)"
  } catch {
    Add-Result "mirror-fallback-positive" $false $_.Exception.Message
  }

} finally {
  foreach ($tp in $trackedProcs) { Stop-TrackedProcess $tp 1500 }
  Start-Sleep -Milliseconds 500
  foreach ($dirName in @("case-positive", "case-tamper", "case-forged", "case-rollback", "case-mirror")) {
    foreach ($left in (Get-ChildNoriProcesses (Join-Path $WorkDir $dirName))) {
      Stop-Process -Id $left.Id -Force -ErrorAction SilentlyContinue
    }
  }
  if ($serverProc) { Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue }
}

Write-Output "=== E2E SUMMARY ==="
$results | Format-Table -AutoSize | Out-String | Write-Output
$resultJson = Join-Path $WorkDir "results.json"
$results | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $resultJson -Encoding UTF8
$failed = @($results | Where-Object { -not $_.ok })
Write-Output "TOTAL=$($results.Count) FAILED=$($failed.Count) RESULTS_JSON=$resultJson"
if ($failed.Count -gt 0) { exit 1 }
exit 0
