<#
.SYNOPSIS
  Generate a self-signed code-signing certificate for Nori MSIX sideloading.

.DESCRIPTION
  Creates the certificate in Cert:\CurrentUser\My (no administrator rights required),
  exports:
    - nori-dev.pfx (private key, password protected)
    - nori.cer     (public certificate only - safe to share, used for manual TrustedPeople import by end users)
    - cert-password.txt (UTF-8 password file, kept next to the .pfx OUTSIDE version control)

  It NEVER imports the certificate into TrustedPeople or Root stores and never touches system trust settings.
#>
[CmdletBinding()]
param(
  [string]$OutDir = (Join-Path $env:USERPROFILE ".nsh-keys\msix"),
  [string]$Password = "",
  [switch]$Force
)

$ErrorActionPreference = "Stop"

# Read publisher subject from nsh.json so MSIX identity and certificate subject always match.
$repoRoot = Split-Path -Parent $PSScriptRoot
$nshJsonPath = Join-Path $repoRoot "nsh.json"
$publisher = "CN=Nori"
if (Test-Path -LiteralPath $nshJsonPath) {
  $cfg = Get-Content -LiteralPath $nshJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($cfg.windows -and $cfg.windows.publisher) { $publisher = [string]$cfg.windows.publisher }
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$pfxPath = Join-Path $OutDir "nori-dev.pfx"
$cerPath = Join-Path $OutDir "nori.cer"
$pwdPath = Join-Path $OutDir "cert-password.txt"

if (-not $Force -and (Test-Path -LiteralPath $pfxPath) -and (Test-Path -LiteralPath $cerPath) -and (Test-Path -LiteralPath $pwdPath)) {
  Write-Output "Reusing existing certificate files in $OutDir (pass -Force to regenerate)."
  Write-Output "PFX=$pfxPath"
  Write-Output "CER=$cerPath"
  Write-Output "PWD_FILE=$pwdPath"
  return
}

if ([string]::IsNullOrEmpty($Password)) {
  # Cryptographically random URL-safe password (32 chars).
  $bytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
  $Password = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', 'A').Replace('/', 'B')
}

$cert = New-SelfSignedCertificate `
  -Type CodeSigningCert `
  -Subject $publisher `
  -FriendlyName "Nori MSIX Self-Signed Code Signing" `
  -KeyAlgorithm RSA `
  -KeyLength 3072 `
  -HashAlgorithm SHA256 `
  -CertStoreLocation "Cert:\CurrentUser\My" `
  -KeyExportPolicy Exportable `
  -NotBefore (Get-Date).AddDays(-2) `
  -NotAfter (Get-Date).AddYears(3) `
  -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={critical}{text}ca=false")

$secure = ConvertTo-SecureString -String $Password -Force -AsPlainText
Export-PfxCertificate -Cert $cert -FilePath $pfxPath -Password $secure -Force | Out-Null
Export-Certificate -Cert $cert -FilePath $cerPath -Type CERT -Force | Out-Null
[System.IO.File]::WriteAllText($pwdPath, $Password + "`n", (New-Object System.Text.UTF8Encoding($false)))

Write-Output "Created self-signed code signing certificate in Cert:\CurrentUser\My (Subject: $publisher, Thumbprint: $($cert.Thumbprint))"
Write-Output "The certificate was NOT added to TrustedPeople or any trusted root store."
Write-Output "PFX=$pfxPath"
Write-Output "CER=$cerPath"
Write-Output "PWD_FILE=$pwdPath"
Write-Output "THUMBPRINT=$($cert.Thumbprint)"
