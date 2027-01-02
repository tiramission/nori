//! Synchronous TSX-facing `Term` module bridging to the pure-Rust terminal engine.
//!
//! All methods without `ModuleCx` run synchronously in the JS call on NSH's engine,
//! returning plain values (`String`, `bool`, `u32`) and throwing on `Err`.

use nsh_core::prelude::module;
use serde_json::{Value, json};

use crate::{engine, paths, split_tree, sys, updater};

/// Native bridge for PTY sessions, VT/grid state, settings, paths and updates.
#[module]
pub struct Term;

#[allow(non_snake_case)]
#[module]
impl Term {
    /// Creates a session and starts its shell. Returns the numeric session id.
    pub fn createSession(
        cols: u32,
        rows: u32,
        profile_id: String,
        cwd: String,
        encoding: String,
    ) -> Result<u32, String> {
        engine::ensure_runtime_hooks();
        engine::create_session(cols, rows, &profile_id, &cwd, &encoding)
    }

    /// Closes a session and terminates its process tree.
    pub fn closeSession(id: u32) -> bool {
        engine::close_session(id)
    }

    /// Closes sessions given as comma-separated ids ("1,2,3"). Returns how many closed.
    pub fn closeSessions(ids_csv: String) -> u32 {
        let ids: Vec<u32> = ids_csv
            .split(',')
            .filter_map(|s| s.trim().parse::<u32>().ok())
            .collect();
        engine::close_tab_sessions(&ids)
    }

    /// Closes every live session (used on window close and updater exit).
    pub fn closeAllSessions() {
        engine::close_all_sessions();
    }

    /// Lists live session ids as JSON array string.
    pub fn sessionIdsJson() -> String {
        engine::session_ids_json()
    }

    /// Restarts a dead or running session in place (reuses the same session id).
    pub fn restartSession(id: u32) -> Result<u32, String> {
        engine::restart_session(id)
    }

    /// Writes UTF-8 text input encoded for the session's encoding mode.
    pub fn writeInput(id: u32, text: String) -> bool {
        engine::write_input(id, &text)
    }

    /// Encodes and writes a special/modifier key press to the PTY.
    pub fn writeKey(
        id: u32,
        key: String,
        code: String,
        ctrl: bool,
        alt: bool,
        shift: bool,
        meta: bool,
    ) -> bool {
        engine::write_key(id, &key, &code, ctrl, alt, shift, meta)
    }

    /// Pastes text with multi-line confirmation and bracketed-paste support.
    /// Returns JSON `{status: "sent"|"confirm"|"error", ...}`.
    pub fn paste(id: u32, text: String, confirmed: bool) -> String {
        engine::paste(id, &text, confirmed)
    }

    /// Cancels a pending unconfirmed multi-line paste so its text is never sent later.
    pub fn cancelPaste(id: u32) {
        engine::cancel_pending_paste(id);
    }

    /// Resizes a session's grid and underlying PTY to `cols` x `rows`.
    pub fn resize(id: u32, cols: u32, rows: u32) {
        engine::resize_session(id, cols.max(2), rows.max(1));
    }

    /// Scrolls viewport by `delta` lines (positive scrolls back into history).
    pub fn scrollLines(id: u32, delta: i32) -> i32 {
        engine::scroll_lines(id, delta)
    }

    /// Sets scrollback offset from bottom (0 = bottom).
    pub fn setScrollOffset(id: u32, offset: u32) {
        engine::set_scroll_offset(id, offset);
    }

    /// Forwards a mouse report to the session when mouse mode is active.
    #[allow(clippy::too_many_arguments)]
    pub fn mouseReport(
        id: u32,
        button: i32,
        col: u32,
        row: u32,
        release: bool,
        motion: bool,
        ctrl: bool,
        alt: bool,
        shift: bool,
        wheel: i32,
    ) -> bool {
        engine::mouse_report(
            id, button, col, row, release, motion, ctrl, alt, shift, wheel,
        )
    }

    /// Reports whether mouse reporting mode is enabled on the session.
    pub fn mouseReportingEnabled(id: u32) -> bool {
        serde_json::from_str::<Value>(&engine::meta_json(id))
            .ok()
            .and_then(|v| v.get("mouseMode").and_then(Value::as_bool))
            .unwrap_or(false)
    }

    /// Begins a mouse/keyboard selection at buffer line `line`, column `col`.
    pub fn selectionBegin(id: u32, line: u32, col: u32, rectangular: bool) {
        engine::selection_begin(id, line, col, rectangular);
    }

    /// Extends an active selection to buffer line `line`, column `col`.
    pub fn selectionUpdate(id: u32, line: u32, col: u32) {
        engine::selection_update(id, line, col);
    }

    /// Finishes an active selection and returns the selected text.
    pub fn selectionEnd(id: u32) -> String {
        engine::selection_end(id)
    }

    /// Selects the word under buffer coordinates `(line, col)` and returns it.
    pub fn selectWord(id: u32, line: u32, col: u32) -> String {
        engine::select_word(id, line, col)
    }

    /// Selects the entire retained buffer and returns its text.
    pub fn selectAll(id: u32) -> String {
        engine::select_all(id)
    }

    /// Returns the current selection text (empty string when no selection).
    pub fn selectionText(id: u32) -> String {
        engine::selection_text(id)
    }

    /// Whether a non-empty selection exists.
    pub fn hasSelection(id: u32) -> bool {
        engine::has_selection(id)
    }

    /// Clears the current selection.
    pub fn clearSelection(id: u32) {
        engine::clear_selection(id);
    }

    /// Pops an OSC 52 clipboard copy request from the session, if any.
    pub fn pollClipboard(id: u32) -> String {
        engine::poll_clipboard(id)
    }

    /// Sets the scrollback search query (`case_sensitive`). Returns `{"count":n,"activeIndex":i}`.
    pub fn searchSet(id: u32, query: String, case_sensitive: bool) -> String {
        engine::search_set(id, &query, case_sensitive)
    }

    /// Steps to the next (`delta > 0`) or previous (`delta < 0`) search match and scrolls to it.
    pub fn searchStep(id: u32, delta: i32) -> String {
        engine::search_step(id, delta)
    }

    /// Clears search highlights for a session.
    pub fn searchClear(id: u32) {
        engine::search_clear(id);
    }

    /// Session metadata JSON (title, cwd, running, exitCode, cols, rows, transport, etc.).
    pub fn metaJson(id: u32) -> String {
        engine::meta_json(id)
    }

    /// Cursor rectangle info JSON `{col, row, visible, shape}`.
    pub fn cursorRectJson(id: u32) -> String {
        engine::cursor_rect_json(id)
    }

    /// Plain text of the full retained buffer (scrollback + screen) for search/diagnostics/tests.
    pub fn bufferText(id: u32) -> String {
        engine::buffer_text(id)
    }

    /// Exports scrollback buffer to `dest_path` (or default exports folder when empty).
    pub fn exportBuffer(id: u32, dest_path: String) -> Result<String, String> {
        engine::export_buffer(id, &dest_path)
    }

    /// Exports scrollback buffer and returns structured info JSON `{path, lines, bytes}`.
    pub fn exportBufferInfo(id: u32, dest_path: String) -> Result<String, String> {
        engine::export_buffer_info(id, &dest_path)
    }

    /// Measures font metrics from the native canvas and shares cell geometry with IME layout.
    pub fn setCellMetrics(cell_w: f64, line_h: f64, ascent: f64) {
        engine::set_cell_metrics(cell_w as f32, line_h as f32, ascent as f32);
    }

    /// Returns current monospace cell metrics JSON `{cellWidth, lineHeight, ascent}`.
    pub fn cellMetricsJson() -> String {
        engine::cell_metrics_json()
    }

    /// Loads full config state JSON (`config`, `warning`, `paths`, `portable`, `msix`, `version`, `systemDark`).
    pub fn loadConfigStateJson() -> String {
        engine::ensure_runtime_hooks();
        engine::load_config_state_json()
    }

    /// Deep-merges `patch_json` into the active config, persists it, and applies live settings.
    pub fn saveConfig(patch_json: String) -> String {
        engine::save_config_json(&patch_json)
    }

    /// Reloads `config.json` from disk (external edits), falling back safely on corruption.
    pub fn reloadConfigFromDisk() -> String {
        engine::reload_config_from_disk_json()
    }

    /// Resets configuration back to defaults (keeping detected profiles).
    pub fn resetConfig() -> String {
        engine::reset_config_json()
    }

    /// Returns the active resolved `Palette` JSON (terminal + ui color tokens).
    pub fn resolvedPaletteJson() -> String {
        engine::resolved_palette_json()
    }

    /// Returns all bundled + hot-loaded user palettes as JSON array.
    pub fn palettesJson() -> String {
        engine::palettes_json()
    }

    /// Returns theme registry state JSON `{dir, builtinIds, themes, diagnostics}`.
    pub fn themesStateJson() -> String {
        engine::themes_state_json()
    }

    /// Cheap fingerprint of the user themes directory (for hot-reload polling).
    pub fn themesFingerprint() -> String {
        engine::themes_fingerprint()
    }

    /// Re-scans `themes/*.json`; returns state JSON plus `{themeReset, theme}`.
    pub fn reloadThemesJson() -> String {
        engine::reload_themes_json()
    }

    /// Ensures the user themes directory exists and opens it in Explorer.
    pub fn openThemesDir() -> Result<String, String> {
        engine::open_themes_dir()
    }

    /// Exports the active theme as an editable JSON template into `themes/`.
    pub fn exportThemeTemplate() -> Result<String, String> {
        engine::export_theme_template()
    }

    /// Returns SSH environment state JSON (`available`, `sshExe`, `sshDir`, `configPath`, `publicKeys`, ...).
    pub fn sshStateJson() -> String {
        crate::ssh::ssh_state_json()
    }

    /// Builds an ephemeral session Profile JSON for an SSH host (argv array, no shell string).
    pub fn sshProfileJson(host_json: String) -> Result<String, String> {
        crate::ssh::ssh_profile_json(&host_json)
    }

    /// Parses `~/.ssh/config` Host aliases into host record JSON array.
    pub fn sshConfigHostsJson() -> Result<String, String> {
        crate::ssh::import_ssh_config_json()
    }

    /// Sanitizes/validates one SSH host record JSON; returns `{ok, host|error}`.
    pub fn sanitizeSshHostJson(host_json: String) -> String {
        crate::ssh::sanitize_host_json(&host_json).to_string()
    }

    /// Parses quick-connect input (`[ssh://]user@host[:port]`) into `{ok, host, user, port|error}`.
    pub fn parseSshTargetJson(input: String) -> String {
        crate::ssh::parse_ssh_target_json(&input)
    }

    /// Ensures `~/.ssh` exists and opens it in Explorer.
    pub fn openSshDir() -> Result<String, String> {
        crate::ssh::open_ssh_dir()
    }

    /// Text of the user's preferred public key file (empty when none exists).
    pub fn sshPublicKeyText() -> String {
        crate::ssh::ssh_public_key_text()
    }

    /// Returns installed monospace font families actually present on the system.
    pub fn availableFontsJson() -> String {
        engine::available_fonts_json()
    }

    /// Returns all selectable installed font families as `{ family, monospace }[]` JSON.
    pub fn installedFontsJson() -> String {
        engine::installed_fonts_json()
    }

    /// Saves workspace/session layout state text to `session.json`.
    pub fn saveSession(text: String) -> bool {
        engine::save_session_text(&text)
    }

    /// Loads saved workspace/session layout text (empty string if none).
    pub fn loadSession() -> String {
        engine::load_session_text()
    }

    /// Ensures config file exists on disk and opens it in Notepad (user-initiated only).
    pub fn openConfigFile() -> Result<(), String> {
        let _ = engine::save_config_json("{}");
        let state: Value =
            serde_json::from_str(&engine::load_config_state_json()).unwrap_or_else(|_| json!({}));
        let path = state
            .get("paths")
            .and_then(|p| p.get("configFile"))
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        if path.is_empty() {
            return Err("配置文件路径不可用".to_string());
        }
        engine::open_text_file_with_notepad(&path)
    }

    /// Splits a pane in a JSON split tree (`dir` = `"row"` or `"column"`). Returns updated tree JSON.
    pub fn splitTreeSplit(
        tree_json: String,
        pane_id: String,
        dir: String,
        profile_id: String,
        session_id: u32,
        cwd: String,
    ) -> Result<String, String> {
        split_tree::split_json(
            &tree_json,
            &pane_id,
            &dir,
            &format!("pane-{session_id}"),
            session_id,
            &profile_id,
            &cwd,
        )
    }

    /// Closes a pane in a JSON split tree. Returns JSON `{tree, focusPaneId, removed}`.
    pub fn splitTreeClose(tree_json: String, pane_id: String) -> String {
        split_tree::close_json(&tree_json, &pane_id)
            .unwrap_or_else(|e| json!({"error": e, "tree": tree_json}).to_string())
    }

    /// Updates a split node's ratio (0.15..=0.85). Returns updated tree JSON.
    pub fn splitTreeRatio(
        tree_json: String,
        split_id: String,
        ratio: f64,
    ) -> Result<String, String> {
        split_tree::set_ratio_json(&tree_json, &split_id, ratio as f32)
    }

    /// Finds neighbor pane id in `direction` (`"left"`, `"right"`, `"up"`, `"down"`).
    pub fn splitTreeNeighbor(tree_json: String, pane_id: String, direction: String) -> String {
        split_tree::neighbor_json(&tree_json, &pane_id, &direction)
    }

    /// Lists leaf pane descriptors of a JSON split tree as JSON array.
    pub fn splitTreeLeaves(tree_json: String) -> String {
        split_tree::parse_tree(&tree_json)
            .ok()
            .map(|t| {
                let items: Vec<Value> = split_tree::leaves(&t)
                    .into_iter()
                    .map(|l| json!({"paneId": l.pane_id, "sessionId": l.session_id}))
                    .collect();
                serde_json::to_string(&items).unwrap_or_else(|_| "[]".into())
            })
            .unwrap_or_else(|| "[]".into())
    }

    /// Wraps a single-leaf tree JSON for a pane/session pair.
    pub fn splitTreeLeaf(
        pane_id: String,
        session_id: u32,
        profile_id: String,
        cwd: String,
    ) -> String {
        let cwd_opt = if cwd.trim().is_empty() {
            None
        } else {
            Some(cwd)
        };
        split_tree::tree_to_json(&split_tree::leaf(
            &pane_id,
            session_id,
            &profile_id,
            cwd_opt,
        ))
        .unwrap_or_else(|_| "{}".into())
    }

    /// Application version string (e.g. "0.1.0").
    pub fn appVersion() -> String {
        sys::app_version()
    }

    /// Build number string ("1").
    pub fn buildNumber() -> String {
        "1".to_string()
    }

    /// Whether portable mode is active (`portable.flag` beside the executable).
    pub fn isPortable() -> bool {
        paths::global().is_portable()
    }

    /// Whether running inside an MSIX package container.
    pub fn isMsix() -> bool {
        sys::is_msix_package()
    }

    /// Effective PTY transport (`"conpty"` or `"pipe-fallback"`) and fallback reason info.
    pub fn transportInfoJson() -> String {
        json!({
            "fallbackReason": crate::pty::conpty_fallback_reason(),
            "requireReal": crate::pty::require_real_conpty(),
            "channel": if crate::pty::conpty_fallback_reason().is_some() { "pipe-fallback" } else { "conpty" },
        })
        .to_string()
    }

    /// Opt-in PowerShell shell integration details (script path, appended args per
    /// PowerShell profile, whether any user startup file is touched).
    pub fn shellIntegrationInfoJson() -> String {
        crate::shell_integration::info_json(&engine::app_config())
    }

    /// Data directory absolute path.
    pub fn dataDir() -> String {
        paths::global().data_dir.to_string_lossy().into_owned()
    }

    /// Logs directory absolute path.
    pub fn logsDir() -> String {
        paths::global().logs_dir.to_string_lossy().into_owned()
    }

    /// Initial launch working directory when launched from Explorer "Open in Nori".
    pub fn initialLaunchCwd() -> String {
        sys::initial_launch_cwd().unwrap_or_default()
    }

    /// Structured diagnostic report JSON (versions, paths, transport, OS, fonts, etc.).
    pub fn diagnosticsJson() -> String {
        engine::diagnostics_json()
    }

    /// Whether Explorer "Open in Nori" context-menu entries are registered for this user.
    pub fn explorerMenuEnabled() -> bool {
        sys::explorer_menu_enabled()
    }

    /// Enables or disables Explorer "Open in Nori" HKCU context-menu entries (non-elevated).
    pub fn setExplorerMenu(enabled: bool) -> Result<(), String> {
        sys::set_explorer_menu(enabled)
    }

    /// Current self-update state JSON (`status`, `currentVersion`, `latestVersion`, `notes`, `progress`, `error`, `channel`).
    pub fn updateStateJson() -> String {
        updater::update_state_json()
    }

    /// Starts an asynchronous update check (silent on startup or manual from UI).
    pub fn checkUpdates(manual: bool) {
        updater::check_for_updates_async(manual);
    }

    /// Applies a downloaded update (restarts into portable swap / silent Inno / MSIX update).
    pub fn applyUpdate() {
        updater::apply_update_async();
    }

    /// Resets update state back to idle.
    pub fn resetUpdateState() {
        updater::reset_idle();
    }

    /// Positions the Windows IME composition and candidate window at the terminal cursor.
    pub fn setImeCursorPos(clientX: f64, clientY: f64, cellW: f64, cellH: f64) -> bool {
        sys::set_ime_cursor_pos(clientX as f32, clientY as f32, cellW as f32, cellH as f32)
    }

    /// Queries current IME composition/candidate window positions (diagnostics and tests).
    pub fn imePositionsJson() -> String {
        sys::ime_positions_json()
    }

    /// Native engine version identifier for diagnostics.
    pub fn nativeEngineInfo() -> String {
        format!(
            "nori-native {} (NSH 0.12.0 native win32 Direct2D/DirectWrite)",
            env!("CARGO_PKG_VERSION")
        )
    }

    /// Delivers focus in/out reports to sessions that enabled DEC 1004.
    pub fn setSessionFocus(id: u32, focused: bool) -> bool {
        engine::set_session_focus(id, focused)
    }

    /// OSC 8 link URL at a visible screen cell: `{"url":"..."}` or `{}`.
    pub fn linkAtViewJson(id: u32, viewRow: u32, col: u32) -> String {
        engine::link_at_view_json(id, viewRow, col)
    }

    /// OSC 133 prompt marker lines and the latest command exit code.
    pub fn promptsJson(id: u32) -> String {
        engine::prompts_json(id)
    }

    /// Scrolls to the previous (-1) or next (+1) prompt marker; returns the new scroll offset or -1.
    pub fn jumpPrompt(id: u32, direction: i32) -> i32 {
        engine::jump_prompt(id, direction)
    }

    /// Opens an http/https/mailto URL in the system default handler after validation.
    pub fn openExternalUrl(url: String) -> Result<(), String> {
        engine::open_external_url(&url)
    }

    /// Writes UTF-8 text atomically (temp file + rename) for local test automation.
    pub fn bridgeFileWrite(path: String, content: String) -> Result<bool, String> {
        let p = std::path::PathBuf::from(&path);
        if let Some(parent) = p.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let tmp = p.with_extension("part");
        std::fs::write(&tmp, content.as_bytes()).map_err(|e| e.to_string())?;
        if std::fs::rename(&tmp, &p).is_err() {
            if p.exists() {
                std::fs::remove_file(&p).map_err(|e| e.to_string())?;
            }
            std::fs::rename(&tmp, &p).map_err(|e| e.to_string())?;
        }
        Ok(true)
    }

    /// Reads UTF-8 text; returns "" when missing or unreadable.
    pub fn bridgeFileRead(path: String) -> String {
        std::fs::read_to_string(&path).unwrap_or_default()
    }

    /// Lists sorted file names in a directory as a JSON array ([] if missing).
    pub fn bridgeDirList(path: String) -> String {
        let mut names: Vec<String> = Vec::new();
        if let Ok(rd) = std::fs::read_dir(&path) {
            for entry in rd.flatten() {
                if let Ok(n) = entry.file_name().into_string() {
                    names.push(n);
                }
            }
        }
        names.sort();
        serde_json::to_string(&names).unwrap_or_else(|_| "[]".into())
    }

    /// Deletes a file, ignoring missing-file errors.
    pub fn bridgeFileDelete(path: String) -> bool {
        match std::fs::remove_file(&path) {
            Ok(_) => true,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => true,
            Err(_) => false,
        }
    }
}
