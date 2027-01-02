<#
.SYNOPSIS
  Build Nori Windows distribution forms reproducibly (local and GitHub Actions).

.DESCRIPTION
  Produces in -OutDir:
    - Inno Setup installer: Nori-<version>-setup.exe (+ alias Nori-setup.exe)
        per-user install ({localappdata}\Programs\Nori), PrivilegesRequired=lowest, zero UAC
        Start Menu shortcut by default; Desktop shortcut opt-in ([Tasks], unchecked by default)
        Explorer context menu "在此处打开 Nori" under HKCU\Software\Classes (Directory + Background)
        uninstall keeps user config by default (interactive confirmation dialog optional delete)
    - Portable green archive: Nori-<version>-windows-x86_64.zip (+ alias Nori-portable.zip)
        flat root with Nori.exe, nsh/, and empty portable.flag
    - MSIX package: Nori-<version>-windows-x86_64.msix (+ alias Nori.msix) signed via --sign when -PfxPath given
        plus public certificate Nori.cer (never private keys)
    - SHA256SUMS.txt covering the versioned packages (+ .cer)

  Switches:
    -OnlyPortable  Only run nsh package + build portable zip (useful for version-specific E2E fixtures)
    -SkipMsix      Skip MSIX packaging
    -SkipInstallerCompile  Do not invoke ISCC.exe (still writes customized .iss)
#>
[CmdletBinding()]
param(
  [string]$RepoRoot = (Split-Path -Parent $PSScriptRoot),
  [string]$Version = "",
  [int]$Build = 0,
  [string]$OutDir = "",
  [string]$PfxPath = "",
  [string]$CerPath = "",
  [string]$MsixPassword = "",
  [switch]$OnlyPortable,
  [switch]$SkipMsix,
  [switch]$SkipInstallerCompile
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

function InnoEsc([string]$s) { return ($s.Replace("'", "''")).Replace("{", "{{") }

function Find-WindowsSdkTool {
  param([string]$Name)
  $cmd = Get-Command "$Name.exe" -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $sdkBinRoot = "C:\Program Files (x86)\Windows Kits\10\bin"
  if (Test-Path -LiteralPath $sdkBinRoot) {
    $sdkBins = Get-ChildItem -LiteralPath $sdkBinRoot -Directory | Where-Object { $_.Name -match '^10\.' } | Sort-Object Name -Descending
    foreach ($d in $sdkBins) {
      foreach ($arch in @("x64", "x86")) {
        $cand = Join-Path $d.FullName "$arch\$Name.exe"
        if (Test-Path -LiteralPath $cand) { return $cand }
      }
    }
  }
  throw "$Name.exe not found; install the Windows SDK"
}

function Build-NoriContextMenuDll {
  param([string]$RepoRoot, [string]$OutDir)
  $crate = Join-Path $RepoRoot "ext\nori-context-menu"
  $cargoToml = Join-Path $crate "Cargo.toml"
  if (-not (Test-Path -LiteralPath $cargoToml)) { throw "Context menu crate missing: $cargoToml" }
  $cargo = Get-Command "cargo.exe" -ErrorAction SilentlyContinue
  if (-not $cargo) { throw "cargo.exe not found; install Rust to build NoriContextMenu.dll" }
  Write-Host "=== Building NoriContextMenu.dll ==="
  & $cargo.Source build --manifest-path $cargoToml --release | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "cargo build for nori-context-menu failed with exit code $LASTEXITCODE" }
  $dll = Join-Path $crate "target\release\nori_context_menu.dll"
  if (-not (Test-Path -LiteralPath $dll)) { throw "Context menu DLL missing: $dll" }
  return $dll
}

function Add-NoriMsixContextMenuExtensions {
  param(
    [string]$ManifestPath,
    [string]$Clsid,
    [string]$PackageName,
    [string]$Publisher,
    [string]$ApplicationId
  )
  [xml]$doc = Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8
  $root = $doc.DocumentElement
  $identity = $doc.Package.Identity
  if ([string]$identity.Name -ne $PackageName -or [string]$identity.Publisher -ne $Publisher) {
    throw "MSIX identity mismatch: manifest=$($identity.Name) / $($identity.Publisher), expected=$PackageName / $Publisher"
  }
  $app = @($doc.Package.Applications.Application) | Where-Object { [string]$_.Id -eq $ApplicationId } | Select-Object -First 1
  if (-not $app) { throw "MSIX Application Id '$ApplicationId' not found in $ManifestPath" }

  $ns = @{
    com = "http://schemas.microsoft.com/appx/manifest/com/windows10"
    desktop4 = "http://schemas.microsoft.com/appx/manifest/desktop/windows10/4"
    desktop5 = "http://schemas.microsoft.com/appx/manifest/desktop/windows10/5"
  }
  foreach ($prefix in $ns.Keys) {
    if (-not $root.GetAttribute("xmlns:$prefix")) {
      $attr = $doc.CreateAttribute("xmlns", $prefix, "http://www.w3.org/2000/xmlns/")
      $attr.Value = $ns[$prefix]
      [void]$root.Attributes.Append($attr)
    }
  }
  $ignorable = @(([string]$root.GetAttribute("IgnorableNamespaces")) -split '\s+' | Where-Object { $_ })
  foreach ($token in @("com", "desktop4", "desktop5")) {
    if ($ignorable -notcontains $token) { $ignorable += $token }
  }
  if ($ignorable -notcontains "uap") { $ignorable = @("uap") + $ignorable }
  if ($ignorable -notcontains "rescap") { $ignorable += "rescap" }
  $root.SetAttribute("IgnorableNamespaces", ($ignorable -join ' '))

  $foundationNs = $root.NamespaceURI
  $exts = @($app.ChildNodes) | Where-Object { $_.LocalName -eq "Extensions" -and $_.NamespaceURI -eq $foundationNs } | Select-Object -First 1
  if (-not $exts) {
    $exts = $doc.CreateElement("Extensions", $foundationNs)
    [void]$app.AppendChild($exts)
  }
  foreach ($child in @($exts.ChildNodes)) {
    $category = [string]$child.GetAttribute("Category")
    if ($category -in @("windows.comServer", "windows.fileExplorerContextMenus")) { [void]$exts.RemoveChild($child) }
  }

  $comExt = $doc.CreateElement("com", "Extension", $ns.com)
  $comExt.SetAttribute("Category", "windows.comServer")
  $comServer = $doc.CreateElement("com", "ComServer", $ns.com)
  $surrogate = $doc.CreateElement("com", "SurrogateServer", $ns.com)
  $surrogate.SetAttribute("DisplayName", "Nori Context Menu")
  $cls = $doc.CreateElement("com", "Class", $ns.com)
  $cls.SetAttribute("Id", $Clsid)
  $cls.SetAttribute("Path", "NoriContextMenu.dll")
  $cls.SetAttribute("ThreadingModel", "STA")
  [void]$surrogate.AppendChild($cls)
  [void]$comServer.AppendChild($surrogate)
  [void]$comExt.AppendChild($comServer)
  [void]$exts.AppendChild($comExt)

  $d4 = $doc.CreateElement("desktop4", "Extension", $ns.desktop4)
  $d4.SetAttribute("Category", "windows.fileExplorerContextMenus")
  $menus = $doc.CreateElement("desktop4", "FileExplorerContextMenus", $ns.desktop4)
  foreach ($type in @("Directory", "Directory\Background")) {
    $item = $doc.CreateElement("desktop5", "ItemType", $ns.desktop5)
    $item.SetAttribute("Type", $type)
    $verb = $doc.CreateElement("desktop5", "Verb", $ns.desktop5)
    $verb.SetAttribute("Id", (($type -replace '\\', '') + "OpenInNori"))
    $verb.SetAttribute("Clsid", $Clsid)
    [void]$item.AppendChild($verb)
    [void]$menus.AppendChild($item)
  }
  [void]$d4.AppendChild($menus)
  [void]$exts.AppendChild($d4)

  $settings = [System.Xml.XmlWriterSettings]::new()
  $settings.Encoding = [System.Text.UTF8Encoding]::new($false)
  $settings.Indent = $true
  $writer = [System.Xml.XmlWriter]::Create($ManifestPath, $settings)
  try { $doc.Save($writer) } finally { $writer.Close() }
}

function Build-InnoScriptText {
  param(
    [string]$AppDir, [string]$ExeName, [string]$Product, [string]$Version,
    [string]$OutDir, [string]$SetupBaseName, [string]$IconPath, [string]$PublisherName,
    [bool]$IncludeZh = $true, [string]$ZhIslPath = ""
  )
  $srcDir = InnoEsc $AppDir
  $outDirEsc = InnoEsc $OutDir
  $iconEsc = InnoEsc $IconPath
  $zhIslEsc = if ($ZhIslPath) { $ZhIslPath.Replace('"', '""') } else { "" }

  $lines = @(
    "; Nori per-user Inno Setup script (generated by scripts/build-windows.ps1)"
    "#define MyAppName `"$Product`""
    "#define MyAppVersion `"$Version`""
    "#define MyAppPublisher `"$PublisherName`""
    "#define MyAppExeName `"$ExeName`""
    ""
    "[Setup]"
    "AppId={{8A4C91E2-5B7D-4F63-9A21-C8D0E1F2A3B4}"
    "AppName={#MyAppName}"
    "AppVersion={#MyAppVersion}"
    "AppVerName={#MyAppName} {#MyAppVersion}"
    "AppPublisher={#MyAppPublisher}"
    "DefaultDirName={localappdata}\Programs\Nori"
    "DefaultGroupName=Nori"
    "AllowNoIcons=yes"
    "PrivilegesRequired=lowest"
    "OutputDir=$outDirEsc"
    "OutputBaseFilename=$SetupBaseName"
    "Compression=lzma2/normal"
    "SolidCompression=yes"
    "WizardStyle=modern"
    "ArchitecturesAllowed=x64compatible"
    "ArchitecturesInstallIn64BitMode=x64compatible"
    "UninstallDisplayIcon={app}\$ExeName"
    "UninstallDisplayName={#MyAppName}"
    "CloseApplications=yes"
    "RestartApplications=no"
    "DisableProgramGroupPage=yes"
    "ShowLanguageDialog=auto"
  )
  if ($iconEsc -and (Test-Path -LiteralPath $IconPath)) {
    $lines += "SetupIconFile=$iconEsc"
  }
  $lines += @("", "[Languages]")
  # Chinese is the primary installer language; English stays available as the second entry.
  if ($IncludeZh -and $zhIslEsc) {
    $lines += "Name: `"chinesesimplified`"; MessagesFile: `"$zhIslEsc`""
  }
  $lines += 'Name: "english"; MessagesFile: "compiler:Default.isl"'
  $lines += @(
    ""
    "[Tasks]"
    'Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked'
    ""
    "[Files]"
    "Source: `"$srcDir\*`"; DestDir: `"{app}`"; Flags: ignoreversion recursesubdirs createallsubdirs"
    ""
    "[Icons]"
    'Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"'
    'Name: "{group}\{cm:UninstallProgram,{#MyAppName}}"; Filename: "{uninstallexe}"'
  )
  $lines += @(
    'Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon'
    ""
    "[Registry]"
    'Root: HKCU; Subkey: "Software\Classes\Directory\shell\Nori"; ValueType: string; ValueName: ""; ValueData: "在此处打开 Nori"; Flags: uninsdeletekey'
    'Root: HKCU; Subkey: "Software\Classes\Directory\shell\Nori"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\{#MyAppExeName}"; Flags: uninsdeletekey'
    'Root: HKCU; Subkey: "Software\Classes\Directory\shell\Nori\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" --cwd ""%V"""; Flags: uninsdeletekey'
    'Root: HKCU; Subkey: "Software\Classes\Directory\Background\shell\Nori"; ValueType: string; ValueName: ""; ValueData: "在此处打开 Nori"; Flags: uninsdeletekey'
    'Root: HKCU; Subkey: "Software\Classes\Directory\Background\shell\Nori"; ValueType: string; ValueName: "Icon"; ValueData: "{app}\{#MyAppExeName}"; Flags: uninsdeletekey'
    'Root: HKCU; Subkey: "Software\Classes\Directory\Background\shell\Nori\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExeName}"" --cwd ""%V"""; Flags: uninsdeletekey'
    ""
    "[Run]"
    'Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#MyAppName}}"; Flags: nowait postinstall skipifsilent'
    ""
    "[Code]"
    "var"
    "  ShouldDeleteUserData: Boolean;"
    ""
    "function InitializeUninstall(): Boolean;"
    "begin"
    "  ShouldDeleteUserData := False;"
    "  Result := True;"
    "end;"
    ""
    "procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);"
    "var"
    "  AppDataDir: String;"
    "begin"
    "  if CurUninstallStep = usUninstall then"
    "  begin"
    "    if (not UninstallSilent) then"
    "    begin"
    '      if MsgBox(''是否同时删除 Nori 的用户配置文件？'' + #13#10 + ''（默认保留 %APPDATA%\Nori 下的配置；点击是选项将一并删除）'', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then'
    "        ShouldDeleteUserData := True;"
    "    end;"
    "  end;"
    "  if CurUninstallStep = usPostUninstall then"
    "  begin"
    "    RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\Directory\shell\Nori');"
    "    RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\Directory\Background\shell\Nori');"
    "    if ShouldDeleteUserData then"
    "    begin"
    "      AppDataDir := ExpandConstant('{userappdata}\Nori');"
    "      DelTree(AppDataDir, True, True, True);"
    "    end;"
    "  end;"
    "end;"
    ""
  )
  return ($lines -join "`r`n")
}

$RepoRoot = (Resolve-Path -LiteralPath $RepoRoot).Path
$nshJson = Get-Content -LiteralPath (Join-Path $RepoRoot "nsh.json") -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $Version) { $Version = [string]$nshJson.version }
if ($Build -le 0) { $Build = if ($nshJson.build) { [int]$nshJson.build } else { 1 } }
$Product = [string]$nshJson.name
if (-not $Product) { $Product = "Nori" }
$AppId = [string]$nshJson.id
if (-not $AppId) { $AppId = "io.github.tiramission.nori" }
$publisherName = $nshJson.windows.publisherDisplayName
if (-not $publisherName) { $publisherName = $Product }

if (-not $OutDir) { $OutDir = Join-Path $RepoRoot "dist\windows" }
$OutDir = [System.IO.Path]::GetFullPath($OutDir)
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$nshExe = $null
$cmdNsh = Get-Command "nsh.exe" -ErrorAction SilentlyContinue
if ($cmdNsh) { $nshExe = $cmdNsh.Source }
if (-not $nshExe) { $nshExe = Join-Path $env:LOCALAPPDATA "nsh\bin\nsh.exe" }
if (-not (Test-Path -LiteralPath $nshExe)) { throw "nsh.exe not found" }

$isccExe = $null
$cmdIscc = Get-Command "ISCC.exe" -ErrorAction SilentlyContinue
if ($cmdIscc) { $isccExe = $cmdIscc.Source }
$isccCandidates = @(
  "C:\Users\jaign\InnoSetup6\ISCC.exe",
  "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
  "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
  (Join-Path $env:LOCALAPPDATA "Programs\Inno Setup 6\ISCC.exe")
)
foreach ($c in $isccCandidates) {
  if (-not $isccExe -and $c -and (Test-Path -LiteralPath $c)) { $isccExe = $c }
}

$stageInno = Join-Path $OutDir "_stage_inno"
New-Item -ItemType Directory -Force -Path $stageInno | Out-Null

Push-Location $RepoRoot
try {
  Write-Output "=== nsh package --target windows ($Version, build $Build) ==="
  & $nshExe package --target windows --app-version $Version --build $Build --id $AppId --icon (Join-Path $RepoRoot "assets\icon.svg") -o $stageInno
  if ($LASTEXITCODE -ne 0) { throw "nsh package --target windows failed with exit code $LASTEXITCODE" }

  $appDir = Join-Path $stageInno $Product
  $exePath = Join-Path $appDir "$Product.exe"
  if (-not (Test-Path -LiteralPath $exePath)) { throw "Packaged executable missing: $exePath" }

  Write-Output "=== Building portable zip ==="
  $portableStage = Join-Path $OutDir "_stage_portable"
  if (Test-Path -LiteralPath $portableStage) { Remove-Item -LiteralPath $portableStage -Recurse -Force -Confirm:$false }
  New-Item -ItemType Directory -Force -Path $portableStage | Out-Null
  robocopy $appDir $portableStage /E /NFL /NDL /NJH /NJS | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy staging portable failed ($LASTEXITCODE)" }
  [System.IO.File]::WriteAllBytes((Join-Path $portableStage "portable.flag"), [byte[]]@())
  $zipOut = Join-Path $OutDir "$Product-$Version-windows-x86_64.zip"
  if (Test-Path -LiteralPath $zipOut) { Remove-Item -LiteralPath $zipOut -Force -Confirm:$false }
  Compress-Archive -Path (Join-Path $portableStage "*") -DestinationPath $zipOut -CompressionLevel Optimal -Force
  Copy-Item -LiteralPath $zipOut -Destination (Join-Path $OutDir "$Product-portable.zip") -Force

  $iconIco = Join-Path $appDir "nsh\icon.ico"
  $issOut = Join-Path $OutDir "$Product-$Version-setup.iss"
  # Bundled Inno Setup 6.5+ Chinese Simplified messages (installer\ChineseSimplified.isl) make the
  # installer Chinese-first even when the local Inno Setup install ships without a Chinese .isl.
  $zhIslPath = Join-Path $RepoRoot "installer\ChineseSimplified.isl"
  $includeZh = Test-Path -LiteralPath $zhIslPath
  if (-not $includeZh -and $isccExe) {
    $isccDir = Split-Path -Parent $isccExe
    $compilerZh = Join-Path $isccDir "Languages\ChineseSimplified.isl"
    if (Test-Path -LiteralPath $compilerZh) {
      $zhIslPath = $compilerZh
      $includeZh = $true
    }
  }
  if (-not $includeZh) { $zhIslPath = "" }
  $issContent = Build-InnoScriptText -AppDir $appDir -ExeName "$Product.exe" -Product $Product -Version $Version -OutDir $OutDir -SetupBaseName "$Product-$Version-setup" -IconPath $iconIco -PublisherName $publisherName -IncludeZh $includeZh -ZhIslPath $zhIslPath
  [System.IO.File]::WriteAllText($issOut, $issContent, (New-Object System.Text.UTF8Encoding($false)))

  if (-not $OnlyPortable -and -not $SkipInstallerCompile) {
    if (-not $isccExe) {
      foreach ($e in @("C:\Program Files (x86)\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe")) {
        if (Test-Path -LiteralPath $e) { $isccExe = $e; break }
      }
    }
    if ((-not $isccExe -or -not (Test-Path -LiteralPath $isccExe)) -and $env:NORI_ALLOW_CHOCO_INNO -eq "1") {
      & choco install innosetup --no-progress -y
      if ($LASTEXITCODE -ne 0) { throw "choco install innosetup failed" }
      $isccExe = "C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
    }
    if (-not $isccExe -or -not (Test-Path -LiteralPath $isccExe)) {
      throw "ISCC.exe not found. Install Inno Setup 6 or use -SkipInstallerCompile."
    }
    Write-Output "=== Compiling custom Inno installer with $isccExe ==="
    & $isccExe $issOut
    if ($LASTEXITCODE -ne 0) { throw "ISCC.exe failed with exit code $LASTEXITCODE" }
    $setupOut = Join-Path $OutDir "$Product-$Version-setup.exe"
    if (-not (Test-Path -LiteralPath $setupOut)) { throw "Expected Inno installer not produced: $setupOut" }
    Copy-Item -LiteralPath $setupOut -Destination (Join-Path $OutDir "$Product-setup.exe") -Force
  }

  if (-not $OnlyPortable -and -not $SkipMsix) {
    Write-Output "=== Building context menu DLL and MSIX package ==="
    $contextDll = Build-NoriContextMenuDll -RepoRoot $RepoRoot -OutDir $OutDir
    $makeappx = Find-WindowsSdkTool "makeappx"
    $signtool = Find-WindowsSdkTool "signtool"

    $msixPackageName = if ($nshJson.windows.identityName) { [string]$nshJson.windows.identityName } else { $AppId }
    $msixPublisher = if ($nshJson.windows.publisher) { [string]$nshJson.windows.publisher } else { "CN=Nori" }
    $msixApplicationId = "App"
    [xml]$embeddedManifest = Get-Content -LiteralPath (Join-Path $RepoRoot "ext\nori-context-menu\nori-context-menu.manifest") -Raw -Encoding UTF8
    $embeddedMsix = $embeddedManifest.SelectSingleNode("//*[local-name()='msix']")
    if (-not $embeddedMsix) { throw "NoriContextMenu.dll identity manifest is missing <msix>" }
    if ([string]$embeddedMsix.GetAttribute("publisher") -ne $msixPublisher -or
        [string]$embeddedMsix.GetAttribute("packageName") -ne $msixPackageName -or
        [string]$embeddedMsix.GetAttribute("applicationId") -ne $msixApplicationId) {
      throw "ext/nori-context-menu/nori-context-menu.manifest is out of sync with nsh.json MSIX identity ($msixPublisher / $msixPackageName / $msixApplicationId)"
    }

    $stageMsix = Join-Path $OutDir "_stage_msix"
    if (Test-Path -LiteralPath $stageMsix) { Remove-Item -LiteralPath $stageMsix -Recurse -Force -Confirm:$false }
    New-Item -ItemType Directory -Force -Path $stageMsix | Out-Null
    Write-Output "=== nsh package --target windows --format msix ==="
    $msixArgs = @("package", "--target", "windows", "--format", "msix", "--app-version", $Version, "--build", "$Build", "--id", $AppId, "--icon", (Join-Path $RepoRoot "assets\icon.svg"), "-o", $stageMsix)
    if ($PfxPath -and -not (Test-Path -LiteralPath $PfxPath)) { throw "MSIX signing certificate not found: $PfxPath" }
    $envMsixPwd = $MsixPassword
    if (-not $envMsixPwd -and $env:NSH_WINDOWS_CERT_PASSWORD) { $envMsixPwd = $env:NSH_WINDOWS_CERT_PASSWORD }
    & $nshExe @msixArgs
    if ($LASTEXITCODE -ne 0) { throw "nsh package --format msix failed with exit code $LASTEXITCODE" }
    $msixBuilt = Join-Path $stageMsix "$Product.msix"
    if (-not (Test-Path -LiteralPath $msixBuilt)) {
      $anyMsix = Get-ChildItem -LiteralPath $stageMsix -Filter "*.msix" -File -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($anyMsix) { $msixBuilt = $anyMsix.FullName }
    }
    if (-not (Test-Path -LiteralPath $msixBuilt)) { throw "MSIX package missing in $stageMsix" }

    Write-Output "=== Injecting Windows 11 context menu into MSIX ==="
    $stageMsixUnpack = Join-Path $OutDir "_stage_msix_unpack"
    if (Test-Path -LiteralPath $stageMsixUnpack) { Remove-Item -LiteralPath $stageMsixUnpack -Recurse -Force -Confirm:$false }
    & $makeappx unpack /p $msixBuilt /d $stageMsixUnpack /o
    if ($LASTEXITCODE -ne 0) { throw "makeappx unpack failed with exit code $LASTEXITCODE" }
    Copy-Item -LiteralPath $contextDll -Destination (Join-Path $stageMsixUnpack "NoriContextMenu.dll") -Force
    Add-NoriMsixContextMenuExtensions -ManifestPath (Join-Path $stageMsixUnpack "AppxManifest.xml") -Clsid "7B3E2A6C-5D4F-4C8A-9E21-B6A0D83F4C71" -PackageName $msixPackageName -Publisher $msixPublisher -ApplicationId $msixApplicationId
    $blockMap = Join-Path $stageMsixUnpack "AppxBlockMap.xml"
    if (Test-Path -LiteralPath $blockMap) { Remove-Item -LiteralPath $blockMap -Force -Confirm:$false }

    $msixOut = Join-Path $OutDir "$Product-$Version-windows-x86_64.msix"
    if (Test-Path -LiteralPath $msixOut) { Remove-Item -LiteralPath $msixOut -Force -Confirm:$false }
    & $makeappx pack /d $stageMsixUnpack /p $msixOut /o
    if ($LASTEXITCODE -ne 0) { throw "makeappx pack failed with exit code $LASTEXITCODE" }
    if ($PfxPath) {
      $signArgs = @("sign", "/fd", "SHA256", "/f", (Resolve-Path -LiteralPath $PfxPath).Path)
      if ($envMsixPwd) { $signArgs += @("/p", $envMsixPwd) }
      $signArgs += $msixOut
      & $signtool @signArgs
      if ($LASTEXITCODE -ne 0) { throw "signtool sign failed with exit code $LASTEXITCODE" }
    }
    Copy-Item -LiteralPath $msixOut -Destination (Join-Path $OutDir "$Product.msix") -Force

    $cerOut = Join-Path $OutDir "Nori.cer"
    if ($CerPath -and (Test-Path -LiteralPath $CerPath)) {
      Copy-Item -LiteralPath $CerPath -Destination $cerOut -Force
    } elseif ($PfxPath -and $envMsixPwd) {
      $certObj = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2((Resolve-Path -LiteralPath $PfxPath).Path, $envMsixPwd, [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet)
      [System.IO.File]::WriteAllBytes($cerOut, $certObj.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert))
    }
  }
} finally {
  Pop-Location
  Remove-Item Env:\NSH_WINDOWS_CERT_PASSWORD -ErrorAction SilentlyContinue
}

Write-Output "=== Writing SHA256SUMS.txt ==="
$hashFiles = Get-ChildItem -LiteralPath $OutDir -File | Where-Object {
  $_.Extension -in @(".exe", ".zip", ".msix", ".cer") -and $_.Name -notin @("Nori-setup.exe", "Nori-portable.zip", "Nori.msix")
} | Sort-Object Name
$lines = @()
foreach ($f in $hashFiles) {
  $h = (Get-FileHash -Algorithm SHA256 -LiteralPath $f.FullName).Hash.ToLowerInvariant()
  $lines += "$h  $($f.Name)"
}
[System.IO.File]::WriteAllLines((Join-Path $OutDir "SHA256SUMS.txt"), $lines, (New-Object System.Text.UTF8Encoding($false)))
Write-Output ($lines -join "`n")
Write-Output "PACKAGES_READY=$OutDir"
