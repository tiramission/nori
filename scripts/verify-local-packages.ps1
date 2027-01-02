<#
.SYNOPSIS
  Local verification of Nori's three Windows distribution forms (Inno per-user installer,
  portable .zip with portable.flag isolation, and self-signed MSIX structure/signature).

.DESCRIPTION
  - Zero UAC, zero elevation: uses ProcessStartInfo with UseShellExecute=false and CreateNoWindow=true,
    never uses -Verb RunAs, never imports certificates into any Windows certificate store,
    never runs Add-AppxPackage.
  - Inno installer: records pre-install HKCU Explorer context-menu keys, Start Menu group and Desktop
    shortcut state; installs /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR=<temp>; launches installed
    Nori.exe with isolated APPDATA and LOCALAPPDATA and NORI_E2E_MARKER_PATH; verifies standard-mode
    data/logs path resolution and portable=false; runs unins000.exe /VERYSILENT and asserts registry
    keys, Start Menu shortcuts and install files are removed cleanly.
  - Portable zip: extracts to temp dir, asserts portable.flag present; launches Nori.exe with marker
    mode; verifies portable=true, data/ and logs under sibling data\ directory, zero writes into
    isolated APPDATA\Nori / LOCALAPPDATA\Nori, and zero leftover Nori processes afterwards; then
    launches the extracted Nori.exe normally, waits for its main window, posts WM_CLOSE and asserts
    the main window hides to the tray while the process stays alive (matching Application.setQuitMode("explicit")),
    then terminates the test process and asserts no leftovers.
  - MSIX: unpacks with makeappx.exe, checks AppxManifest.xml identity/publisher/4-part version, Nori.exe
    and icon resources, verifies the Windows 11 fileExplorerContextMenus/comServer extensions and the
    NoriContextMenu.dll embedded MSIX identity manifest, verifies Authenticode signature block present
    with expected certificate thumbprint while recording signtool trust-chain status honestly
    (self-signed expected to lack chain trust).

  Outputs results JSON to <WorkDir>\package-results.json and exits non-zero on any failure.
#>
[CmdletBinding()]
param(
  [string]$PackagesDir = "",
  [string]$WorkDir = "C:\dev\nori-pkg-test",
  [string]$Version = "0.4.3",
  [string]$ExpectedCertThumbprint = "496C979AA52EFE7804B83E9EDCFF459978F77774"
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$RepoRoot = Split-Path -Parent $PSScriptRoot
if (-not $PackagesDir) { $PackagesDir = Join-Path $RepoRoot "dist\windows" }
$PackagesDir = (Resolve-Path -LiteralPath $PackagesDir).Path
$WorkDir = [System.IO.Path]::GetFullPath($WorkDir)
if (Test-Path -LiteralPath $WorkDir) { Remove-Item -LiteralPath $WorkDir -Recurse -Force -Confirm:$false }
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null

$sdkBin = "C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64"
$makeappx = Join-Path $sdkBin "makeappx.exe"
$signtool = Join-Path $sdkBin "signtool.exe"

$results = New-Object System.Collections.ArrayList
function Add-Check([string]$name, [bool]$ok, [string]$detail) {
  [void]$results.Add([pscustomobject]@{ check = $name; ok = $ok; detail = $detail })
  if ($ok) { Write-Output "PASS [$name]: $detail" } else { Write-Warning "FAIL [$name]: $detail" }
}

function Start-HiddenProcess {
  param([string]$FilePath, [string[]]$Arguments = @(), [hashtable]$EnvMap = @{}, [string]$WorkingDir = "")
  $psi = [System.Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = $FilePath
  foreach ($a in $Arguments) { [void]$psi.ArgumentList.Add($a) }
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $false
  $psi.RedirectStandardError = $false
  if ($WorkingDir) { $psi.WorkingDirectory = $WorkingDir }
  foreach ($k in @($psi.EnvironmentVariables.Keys)) {
    if ($k -like "NORI_*") { $psi.EnvironmentVariables.Remove($k) | Out-Null }
  }
  foreach ($k in $EnvMap.Keys) {
    if ($null -ne $EnvMap[$k]) { $psi.EnvironmentVariables[$k] = [string]$EnvMap[$k] }
  }
  return [System.Diagnostics.Process]::Start($psi)
}

function Invoke-HiddenWait {
  param([string]$FilePath, [string[]]$Arguments = @(), [int]$TimeoutSec = 120, [hashtable]$EnvMap = @{})
  $p = Start-HiddenProcess -FilePath $FilePath -Arguments $Arguments -EnvMap $EnvMap
  if (-not $p.WaitForExit($TimeoutSec * 1000)) {
    try { $p.Kill() } catch {}
    throw "Process timed out after ${TimeoutSec}s: $FilePath"
  }
  $code = $p.ExitCode
  $p.Dispose()
  return $code
}

function Invoke-NoriMarkerRun {
  param([string]$ExePath, [string]$Tag)
  $markerDir = Join-Path $WorkDir "markers"
  New-Item -ItemType Directory -Force -Path $markerDir | Out-Null
  $marker = Join-Path $markerDir "$Tag-marker.json"
  $fakeRoaming = Join-Path $WorkDir "$Tag-roaming"
  $fakeLocal = Join-Path $WorkDir "$Tag-local"
  New-Item -ItemType Directory -Force -Path $fakeRoaming, $fakeLocal | Out-Null
  $envMap = @{
    "APPDATA" = $fakeRoaming
    "LOCALAPPDATA" = $fakeLocal
    "NORI_E2E_MARKER_PATH" = $marker
    "NORI_E2E_EXIT_AFTER_MARKER" = "1"
    "NORI_UPDATE_AUTO_APPLY" = "0"
    "NORI_UPDATE_MIRROR_URL" = ""
  }
  $exeDir = Split-Path -Parent $ExePath
  $p = Start-HiddenProcess -FilePath $ExePath -EnvMap $envMap -WorkingDir $exeDir
  if (-not $p.WaitForExit(40000)) {
    try { $p.Kill() } catch {}
    throw "Nori test process timed out: $ExePath"
  }
  $p.Dispose()
  Start-Sleep -Milliseconds 500
  if (-not (Test-Path -LiteralPath $marker)) { throw "Marker file not written by $ExePath" }
  $j = Get-Content -LiteralPath $marker -Raw -Encoding UTF8 | ConvertFrom-Json
  return [pscustomobject]@{
    Marker = $j
    FakeRoaming = $fakeRoaming
    FakeLocal = $fakeLocal
    ExeDir = $exeDir
  }
}

function Get-OurNoriProcs([string]$underDir) {
  $full = [System.IO.Path]::GetFullPath($underDir)
  return @(Get-Process -Name "Nori" -ErrorAction SilentlyContinue | Where-Object {
    $_.Path -and ([System.IO.Path]::GetFullPath($_.Path).StartsWith($full, [System.StringComparison]::OrdinalIgnoreCase))
  })
}

if (-not ("NativeNoriClose" -as [type])) {
  Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class NativeNoriClose { [DllImport("user32.dll", SetLastError=true)] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd); }'
}

function Test-NoriCloseHidesToTray {
  param([string]$ExePath, [string]$Tag)
  $fakeRoaming = Join-Path $WorkDir "$Tag-close-roaming"
  $fakeLocal = Join-Path $WorkDir "$Tag-close-local"
  New-Item -ItemType Directory -Force -Path $fakeRoaming, $fakeLocal | Out-Null
  $envMap = @{
    "APPDATA" = $fakeRoaming
    "LOCALAPPDATA" = $fakeLocal
    "NORI_UPDATE_AUTO_APPLY" = "0"
    "NORI_UPDATE_MIRROR_URL" = ""
  }
  $p = Start-HiddenProcess -FilePath $ExePath -EnvMap $envMap -WorkingDir (Split-Path -Parent $ExePath)
  try {
    $deadline = (Get-Date).AddSeconds(25)
    $hwnd = [IntPtr]::Zero
    while ((Get-Date) -lt $deadline) {
      $p.Refresh()
      if ($p.HasExited) { return [pscustomobject]@{ Ok = $false; Detail = "exited before a window appeared, exitCode=$($p.ExitCode)" } }
      if ($p.MainWindowHandle -ne [IntPtr]::Zero) { $hwnd = $p.MainWindowHandle; break }
      Start-Sleep -Milliseconds 200
    }
    if ($hwnd -eq [IntPtr]::Zero) { return [pscustomobject]@{ Ok = $false; Detail = "no main window within 25s" } }
    # Let the engine finish loading the app and applying quitMode before the close request.
    Start-Sleep -Milliseconds 1500
    $p.Refresh()
    if ($p.HasExited) { return [pscustomobject]@{ Ok = $false; Detail = "exited before close request, exitCode=$($p.ExitCode)" } }
    [void][NativeNoriClose]::PostMessage($hwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
    $hidden = $false
    $exited = $false
    $hideDeadline = (Get-Date).AddSeconds(5)
    while ((Get-Date) -lt $hideDeadline) {
      $p.Refresh()
      if ($p.HasExited) { $exited = $true; break }
      if (-not [NativeNoriClose]::IsWindowVisible($hwnd)) { $hidden = $true; break }
      Start-Sleep -Milliseconds 150
    }
    $ok = (-not $exited) -and $hidden
    return [pscustomobject]@{ Ok = $ok; Detail = "hwnd=$hwnd, windowHidden=$hidden, processAlive=$(-not $exited), trayCloseKeepsProcessAlive=$ok" }
  } finally {
    if (-not $p.HasExited) { try { $p.Kill() } catch {} }
    $p.Dispose()
  }
}

$regDir = "HKCU:\Software\Classes\Directory\shell\Nori"
$regBg = "HKCU:\Software\Classes\Directory\Background\shell\Nori"
$startGroup = Join-Path ([Environment]::GetFolderPath("ApplicationData")) "Microsoft\Windows\Start Menu\Programs\Nori"
$deskLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "Nori.lnk"
$uninsKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{8A4C91E2-5B7D-4F63-9A21-C8D0E1F2A3B4}_is1"

# Ensure clean pre-state so verification never clobbers pre-existing user state.
$preExisting = (Test-Path $regDir) -or (Test-Path $regBg) -or (Test-Path $startGroup) -or (Test-Path $deskLnk)
if ($preExisting) { throw "Pre-existing Nori Explorer/StartMenu/Desktop registration detected; refusing to touch user state." }

try {
  # ---------------------------------------------------------------------------
  # 1. Inno Setup per-user installer
  # ---------------------------------------------------------------------------
  $setupExe = Join-Path $PackagesDir "Nori-$Version-setup.exe"
  $innoDir = Join-Path $WorkDir "inno-install"
  $rc = Invoke-HiddenWait -FilePath $setupExe -Arguments @("/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/DIR=$innoDir") -TimeoutSec 180
  $installedExe = Join-Path $innoDir "Nori.exe"
  $innoInstalledOk = ($rc -eq 0) -and (Test-Path -LiteralPath $installedExe) -and (-not (Test-Path -LiteralPath (Join-Path $innoDir "portable.flag")))
  $lnkOk = Test-Path -LiteralPath (Join-Path $startGroup "Nori.lnk")
  $regOk = (Test-Path $regDir) -and (Test-Path $regBg)
  $cmdVal = ""
  if ($regOk) { $cmdVal = (Get-ItemProperty -Path "$regDir\command" -Name "(default)" -ErrorAction SilentlyContinue).'(default)' }
  if (-not $cmdVal) {
    try { $cmdVal = (Get-Item -LiteralPath "$regDir\command").GetValue("") } catch {}
  }
  $cmdOk = ($cmdVal -like "*$installedExe*" -and $cmdVal -like "*--cwd*")
  $deskClean = -not (Test-Path -LiteralPath $deskLnk)
  Add-Check "inno-silent-install-no-uac" ($innoInstalledOk -and $lnkOk -and $regOk -and $cmdOk -and $deskClean) "exit=$rc, exe=$innoInstalledOk, startMenu=$lnkOk, hkcuContext=$regOk, cmdOk=$cmdOk, desktopOptInRespected=$deskClean"

  if ($innoInstalledOk) {
    $run = Invoke-NoriMarkerRun -ExePath $installedExe -Tag "inno"
    $m = $run.Marker
    $dataInFakeRoaming = ([string]$m.dataDir).StartsWith($run.FakeRoaming, [System.StringComparison]::OrdinalIgnoreCase)
    $logsInFakeLocal = ([string]$m.logsDir).StartsWith($run.FakeLocal, [System.StringComparison]::OrdinalIgnoreCase)
    $siblingNoData = -not (Test-Path -LiteralPath (Join-Path $innoDir "data"))
    Add-Check "inno-standard-mode-appdata-isolation" (($m.ok -eq $true) -and ($m.portable -eq $false) -and $dataInFakeRoaming -and $logsInFakeLocal -and $siblingNoData) "portable=$($m.portable), version=$($m.version), dataDir=$($m.dataDir), logsDir=$($m.logsDir)"
  }

  $rcU = Invoke-HiddenWait -FilePath (Join-Path $innoDir "unins000.exe") -Arguments @("/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART") -TimeoutSec 180
  Start-Sleep -Seconds 2
  $deadline = (Get-Date).AddSeconds(30)
  while ((Get-Date) -lt $deadline -and ((Test-Path $regDir) -or (Test-Path $regBg) -or (Test-Path -LiteralPath $installedExe))) {
    Start-Sleep -Milliseconds 500
  }
  $regGone = (-not (Test-Path $regDir)) -and (-not (Test-Path $regBg))
  $startGone = (-not (Test-Path -LiteralPath $startGroup)) -or ((Get-ChildItem -LiteralPath $startGroup -Force -ErrorAction SilentlyContinue).Count -eq 0)
  $exeGone = -not (Test-Path -LiteralPath $installedExe)
  $uninsKeyGone = -not (Test-Path $uninsKey)
  Add-Check "inno-silent-uninstall-clean" (($rcU -eq 0) -and $regGone -and $startGone -and $exeGone -and $uninsKeyGone) "uninsExit=$rcU, regRemoved=$regGone, startMenuRemoved=$startGone, exeRemoved=$exeGone, uninstallEntryRemoved=$uninsKeyGone"

  # ---------------------------------------------------------------------------
  # 2. Portable zip
  # ---------------------------------------------------------------------------
  $zipPath = Join-Path $PackagesDir "Nori-$Version-windows-x86_64.zip"
  $portDir = Join-Path $WorkDir "portable-extract"
  Expand-Archive -LiteralPath $zipPath -DestinationPath $portDir -Force
  $flagOk = Test-Path -LiteralPath (Join-Path $portDir "portable.flag")
  $prun = Invoke-NoriMarkerRun -ExePath (Join-Path $portDir "Nori.exe") -Tag "portable"
  $pm = $prun.Marker
  $expectedData = [System.IO.Path]::GetFullPath((Join-Path $portDir "data"))
  $dataOk = ([System.IO.Path]::GetFullPath([string]$pm.dataDir) -eq $expectedData)
  $logsInData = ([string]$pm.logsDir).StartsWith($expectedData, [System.StringComparison]::OrdinalIgnoreCase)
  $dataDirExists = Test-Path -LiteralPath $expectedData
  $roamingNoriAbsent = -not (Test-Path -LiteralPath (Join-Path $prun.FakeRoaming "Nori"))
  $localNoriAbsent = -not (Test-Path -LiteralPath (Join-Path $prun.FakeLocal "Nori"))
  $leftover = (Get-OurNoriProcs $portDir).Count
  Add-Check "portable-flag-and-sibling-data-only" (($pm.ok -eq $true) -and ($pm.portable -eq $true) -and $flagOk -and $dataOk -and $logsInData -and $dataDirExists -and $roamingNoriAbsent -and $localNoriAbsent -and ($leftover -eq 0)) "portable=$($pm.portable), dataDir=$($pm.dataDir), noAppDataWrites=$($roamingNoriAbsent -and $localNoriAbsent), leftoverProcs=$leftover"

  $closeRes = Test-NoriCloseHidesToTray -ExePath (Join-Path $portDir "Nori.exe") -Tag "portable"
  Add-Check "portable-close-main-window-hides-to-tray" $closeRes.Ok $closeRes.Detail

  # ---------------------------------------------------------------------------
  # 3. MSIX structure + self-signed signature (never trust/import)
  # ---------------------------------------------------------------------------
  $msixPath = Join-Path $PackagesDir "Nori-$Version-windows-x86_64.msix"
  $unpackDir = Join-Path $WorkDir "msix-unpack"
  $mkRc = Invoke-HiddenWait -FilePath $makeappx -Arguments @("unpack", "/p", $msixPath, "/d", $unpackDir, "/o") -TimeoutSec 120
  $manifestPath = Join-Path $unpackDir "AppxManifest.xml"
  $msixExePath = Join-Path $unpackDir "Nori.exe"
  [xml]$manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8
  $idName = $manifest.Package.Identity.Name
  $idPub = $manifest.Package.Identity.Publisher
  $idVer = $manifest.Package.Identity.Version
  $ver4 = $idVer -match '^\d+\.\d+\.\d+\.\d+$'
  $exeInPkg = Test-Path -LiteralPath $msixExePath
  $imgs = @(Get-ChildItem -LiteralPath $unpackDir -Recurse -Include *.png, *.ico, *.svg -File -ErrorAction SilentlyContinue).Count
  Add-Check "msix-unpack-manifest-and-assets" (($mkRc -eq 0) -and (Test-Path $manifestPath) -and ($idName -eq "io.github.tiramission.nori") -and ($idPub -eq "CN=Nori") -and $ver4 -and $exeInPkg -and ($imgs -gt 0)) "makeappxExit=$mkRc, Name=$idName, Publisher=$idPub, Version=$idVer, exePresent=$exeInPkg, imageAssets=$imgs"

  $ctxDll = Join-Path $unpackDir "NoriContextMenu.dll"
  $nsm = New-Object System.Xml.XmlNamespaceManager($manifest.NameTable)
  $nsm.AddNamespace("com", "http://schemas.microsoft.com/appx/manifest/com/windows10")
  $nsm.AddNamespace("d4", "http://schemas.microsoft.com/appx/manifest/desktop/windows10/4")
  $nsm.AddNamespace("d5", "http://schemas.microsoft.com/appx/manifest/desktop/windows10/5")
  $ctxClsid = "7B3E2A6C-5D4F-4C8A-9E21-B6A0D83F4C71"
  $comClass = $manifest.SelectSingleNode("//com:Class[@Path='NoriContextMenu.dll']", $nsm)
  $menuExt = $manifest.SelectSingleNode("//d4:Extension[@Category='windows.fileExplorerContextMenus']", $nsm)
  $dirVerb = $manifest.SelectSingleNode("//d5:ItemType[@Type='Directory']/d5:Verb", $nsm)
  $bgVerb = $manifest.SelectSingleNode("//d5:ItemType[@Type='Directory\Background']/d5:Verb", $nsm)
  $ctxManifestOk = (Test-Path -LiteralPath $ctxDll) -and ($null -ne $comClass) -and ($comClass.GetAttribute("Id") -eq $ctxClsid) -and ($comClass.GetAttribute("ThreadingModel") -eq "STA") -and ($null -ne $menuExt) -and ($null -ne $dirVerb) -and ($dirVerb.GetAttribute("Clsid") -eq $ctxClsid) -and ($null -ne $bgVerb) -and ($bgVerb.GetAttribute("Clsid") -eq $ctxClsid)
  Add-Check "msix-win11-context-menu-extension" $ctxManifestOk "dllPresent=$(Test-Path -LiteralPath $ctxDll), comClass=$($null -ne $comClass), directoryVerb=$($null -ne $dirVerb), backgroundVerb=$($null -ne $bgVerb), clsid=$ctxClsid"

  $mt = Join-Path $sdkBin "mt.exe"
  $embeddedPath = Join-Path $WorkDir "context-menu-embedded.manifest"
  $mtRc = Invoke-HiddenWait -FilePath $mt -Arguments @("-inputresource:$ctxDll;#1", "-out:$embeddedPath") -TimeoutSec 60
  $embeddedIdentityOk = $false
  $embeddedDetail = "mtExit=$mtRc"
  if (($mtRc -eq 0) -and (Test-Path -LiteralPath $embeddedPath)) {
    [xml]$embeddedDoc = Get-Content -LiteralPath $embeddedPath -Raw -Encoding UTF8
    $embeddedMsix = $embeddedDoc.SelectSingleNode("//*[local-name()='msix']")
    if ($embeddedMsix) {
      $embPub = $embeddedMsix.GetAttribute("publisher")
      $embName = $embeddedMsix.GetAttribute("packageName")
      $embApp = $embeddedMsix.GetAttribute("applicationId")
      $embeddedIdentityOk = ($embPub -eq $idPub) -and ($embName -eq $idName) -and ($embApp -eq "App")
      $embeddedDetail = "publisher=$embPub, packageName=$embName, applicationId=$embApp"
    }
  }
  Add-Check "msix-context-menu-dll-identity-manifest" $embeddedIdentityOk $embeddedDetail

  $sig = Get-AuthenticodeSignature -LiteralPath $msixPath
  $thumb = if ($sig.SignerCertificate) { $sig.SignerCertificate.Thumbprint } else { "" }
  $stOut = ""
  if ($signtool -and (Test-Path -LiteralPath $signtool)) {
    $stOut = (& $signtool verify /pa $msixPath 2>&1 | Out-String).Trim()
  }
  # signtool exits non-zero on untrusted root for self-signed cert (expected 0x800B0109), signature block must exist
  $sigBlockOk = ($null -ne $sig.SignerCertificate) -and ($thumb -eq $ExpectedCertThumbprint) -and ($stOut -notmatch 'No signature found')
  $stSummary = ($stOut -replace '\s+', ' ')
  if ($stSummary.Length -gt 220) { $stSummary = $stSummary.Substring(0, 220) }
  Add-Check "msix-self-signed-signature-verified-without-import" $sigBlockOk "thumbprint=$thumb, sigStatus=$($sig.Status), signtool='$stSummary' (chain untrusted expected for self-signed; trust store untouched)"

} finally {
  # Clean any stray test processes from WorkDir and ensure registry/menu cleanup on failure
  foreach ($p in (Get-OurNoriProcs $WorkDir)) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  if (Test-Path $regDir) { Remove-Item $regDir -Recurse -Force -ErrorAction SilentlyContinue }
  if (Test-Path $regBg) { Remove-Item $regBg -Recurse -Force -ErrorAction SilentlyContinue }
  if (Test-Path $uninsKey) { Remove-Item $uninsKey -Recurse -Force -ErrorAction SilentlyContinue }
}

$resPath = Join-Path $WorkDir "package-results.json"
$results | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $resPath -Encoding UTF8
$failed = @($results | Where-Object { -not $_.ok })
Write-Output "PACKAGE_CHECKS=$($results.Count) FAILED=$($failed.Count) JSON=$resPath"
if ($failed.Count -gt 0) { exit 1 }
exit 0
