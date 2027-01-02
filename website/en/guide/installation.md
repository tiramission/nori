# Installation & Uninstall

Nori ships three Windows x64 packages for every release on [GitHub Releases](https://github.com/tiramission/nori/releases). None of them requires administrator privileges to install or run.

## 1. Inno Setup installer (`Nori-setup.exe`)

Versioned filename: `Nori-<version>-setup.exe` (for example `Nori-0.2.0-setup.exe`). A fixed-name alias `Nori-setup.exe` is also published for stable download links.

### Install

Run `Nori-0.2.0-setup.exe` interactively or from an unattended script:

```powershell
# Per-user interactive install (no UAC prompt)
.\Nori-0.2.0-setup.exe

# Silent per-user install into a custom directory
.\Nori-0.2.0-setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR="C:\Tools\Nori"
```

Key properties:

- **Privileges:** `PrivilegesRequired=lowest` — standard user token, never requests elevation.
- **Installer language:** Simplified Chinese is the primary wizard language (bundled Inno Setup 6.5+ `installer/ChineseSimplified.isl`); Chinese Windows picks it automatically, and other system languages get a language picker that also offers English.
- **Default directory:** `{localappdata}\Programs\Nori` (that is `%LOCALAPPDATA%\Programs\Nori`).
- **Start Menu:** a `Nori` shortcut group is created by default.
- **Desktop icon:** offered as an optional task, unchecked by default.
- **Explorer context menu:** registers **在此处打开 Nori** under `HKCU\Software\Classes\Directory\shell\Nori` and `HKCU\Software\Classes\Directory\Background\shell\Nori` — both per-user (`HKCU`), so no admin rights are needed. The command passes the folder path via `Nori.exe --cwd "%V"`.
- **PATH:** Nori does not modify system or user `PATH`.

### Uninstall

Uninstall from **Settings → Apps → Installed apps → Nori**, the Start Menu uninstall shortcut, or directly:

```powershell
& "$env:LOCALAPPDATA\Programs\Nori\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
```

- By default uninstalling **preserves** your user data (`%APPDATA%\Nori` including `config.json` and `session.json`). Interactive uninstalls ask whether you want to delete user configuration files too.
- Uninstall always removes the Start Menu shortcuts and both Explorer `HKCU\Software\Classes\...\shell\Nori` keys.
- Logs in `%LOCALAPPDATA%\Nori\logs` are retained unless you delete that folder manually.

## 2. Portable `.zip` (`Nori-portable.zip`)

Versioned filename: `Nori-<version>-windows-x86_64.zip`. Alias: `Nori-portable.zip`.

1. Download and extract the archive to any folder you can write to (for example `D:\Apps\Nori` or a USB drive). Do **not** extract into `C:\Program Files` (which requires admin write rights).
2. Inside the archive root you will see `Nori.exe` and an empty marker file named `portable.flag`.
3. Run `Nori.exe`. Nori detects `portable.flag` next to the executable and switches into **Portable Mode**.

### What Portable Mode guarantees

When `<exe-dir>\portable.flag` exists:

- Configuration, session restore state, logs and caches live **exclusively** under `<exe-dir>\data\`:
  - `<exe-dir>\data\config.json`
  - `<exe-dir>\data\session.json`
  - `<exe-dir>\data\logs\`
  - `<exe-dir>\data\cache\`
- Nori **never writes anything** to `%APPDATA%\Nori` or `%LOCALAPPDATA%\Nori` in Portable Mode.
- Explorer context-menu toggles are disabled/hidden or non-applicable in Portable Mode (Nori never writes registry keys while in portable mode).

To convert a portable copy into a standard-mode copy (or vice versa), simply create or delete `portable.flag` next to `Nori.exe`. If you delete `portable.flag` from a folder that already has `data\`, move your `data\config.json` to `%APPDATA%\Nori\config.json` first so you keep your settings.

To uninstall Portable Mode: close Nori (confirm no `Nori.exe` process remains in Task Manager) and delete the extracted folder. Nothing else was installed.

## 3. MSIX package (`Nori.msix`)

Versioned filename: `Nori-<version>-windows-x86_64.msix`. Aliases: `Nori.msix` and `Nori.cer` (the public code-signing certificate). The MSIX identity is `io.github.tiramission.nori`, publisher `CN=Nori`, with a 4-part version (`0.2.0.0`).

- **Windows 11 modern folder context menu:** the MSIX package bundles a `NoriContextMenu.dll` COM extension and declares `windows.comServer` plus `windows.fileExplorerContextMenus` (`Directory` and `Directory\Background`) in its package manifest, adding **在此处打开 Nori** to the Windows 11 File Explorer context menu (including "Show more options") and opening the target folder via `Nori.exe --cwd "<folder>"`. This channel never writes `HKCU` registry keys — the HKCU context-menu toggle in Settings and the command palette is disabled in MSIX. Windows 10 does not support the modern menu; use the Inno installer if you need an Explorer context menu there.

### Certificate trust and SmartScreen honesty note

**Nori is an independent open-source project and does not purchase commercial EV/OV code-signing certificates.** MSIX requires packages to be signed by a certificate chain trusted by Windows before installation, and exe packages not signed by a widely known CA trigger SmartScreen reputation prompts. Here is the honest, step-by-step way to handle both:

- **MSIX self-signed certificate trust (user store, `TrustedPeople` only):**

  ```powershell
  # Download Nori.msix and Nori.cer from the same release into C:\Temp\nori
  # 1. Optional: verify the certificate thumbprint/subject and package hash first
  Get-PfxCertificate C:\Temp\nori\Nori.cer
  Get-FileHash C:\Temp\nori\Nori.msix -Algorithm SHA256
  # (Compare SHA256 against SHA256SUMS.txt on the release page)

  # 2. Import ONLY into CurrentUser\TrustedPeople — NEVER Root ("Trusted Root Certification Authorities")
  Import-Certificate -FilePath C:\Temp\nori\Nori.cer -CertStoreLocation Cert:\CurrentUser\TrustedPeople

  # 3. Install the package for the current user
  Add-AppxPackage -Path C:\Temp\nori\Nori.msix
  ```

  Importing into `Cert:\CurrentUser\TrustedPeople` only trusts this single specific leaf certificate for your own Windows account. It does not add a CA root and does not allow the certificate to impersonate other publishers. Never run `Import-Certificate` against `Cert:\CurrentUser\Root` or `Cert:\LocalMachine\Root` for Nori. To stop trusting it later:

  ```powershell
  Get-ChildItem Cert:\CurrentUser\TrustedPeople | Where-Object Subject -eq 'CN=Nori' | Remove-Item
  Get-AppxPackage *nori* | Remove-AppxPackage
  ```

> **Upgrading from the 0.1.0 MSIX**: `0.1.0` used identity `io.github.tiramission.mytermnsh`, whereas `0.1.1`+ uses `io.github.tiramission.nori`. Remove the old package first with `Get-AppxPackage io.github.tiramission.mytermnsh | Remove-AppxPackage`, then install the new `.msix` (your `%APPDATA%\Nori` config is untouched).

> **MSIX behaviour since 0.1.8**: the MSIX build displays and uses the physical path `%LOCALAPPDATA%\Packages\<PFN>\LocalCache\Roaming\Nori\config.json` (where Windows already virtualizes AppData), so external Notepad opens the same file; self-update applies in-process through the Windows deployment API and restarts automatically instead of hanging on updating, and failures are shown with a reason on the About page.

> **0.1.11 fixed the MSIX 0.1.9 self-update address error**: 0.1.9 encoded the Windows `\\?\` verbatim path as an invalid `file://%3F/...` during self-update, so updates failed with `HRESULT 0x80070057` even after download and verification succeeded. This was fixed in 0.1.11; if you are still on MSIX 0.1.9, install the current `0.2.0` manually once (`Nori-0.2.0-windows-x86_64.msix`, `Nori-setup.exe` or the portable zip) and in-app self-update works normally afterwards. Inno and portable installs are unaffected.

- **SmartScreen for Inno Setup / direct executable:** because we lack a commercial EV/OV signing certificate with Microsoft SmartScreen reputation, Windows may display **"Windows protected your PC"**. Click **More info**, verify the filename and publisher string, and click **Run anyway**. Verify downloads with `SHA256SUMS.txt` (`Get-FileHash .\Nori-setup.exe -Algorithm SHA256`).

## Verifying downloads

Every release contains `SHA256SUMS.txt`, `latest.json` and `latest.json.sig` (Ed25519 detached signature). In PowerShell:

```powershell
Get-FileHash .\Nori-0.2.0-setup.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```
