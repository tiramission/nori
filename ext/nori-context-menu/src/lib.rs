#![cfg(windows)]
//! Windows 11 File Explorer context-menu COM server for the MSIX package.
//!
//! `NoriContextMenu.dll` implements `IExplorerCommand` + `IObjectWithSite` and is
//! registered through the package manifest (`windows.comServer` and
//! `windows.fileExplorerContextMenus`). The PE resource embeds the package identity
//! manifest so Explorer loads the packaged COM class instead of ignoring it.

use std::cell::RefCell;
use std::ffi::c_void;
use std::mem::size_of;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;

use windows::Win32::Foundation::{
    E_FAIL, E_INVALIDARG, E_NOTIMPL, E_OUTOFMEMORY, E_POINTER, HMODULE, S_FALSE,
};
use windows::Win32::System::Com::{
    CoTaskMemAlloc, CoTaskMemFree, IBindCtx, IClassFactory, IClassFactory_Impl, IServiceProvider,
};
use windows::Win32::System::LibraryLoader::{
    GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS, GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
    GetModuleFileNameW, GetModuleHandleExW,
};
use windows::Win32::System::Ole::{IObjectWithSite, IObjectWithSite_Impl};
use windows::Win32::System::SystemServices::{SFGAO_FILESYSTEM, SFGAO_FLAGS, SFGAO_FOLDER};
use windows::Win32::UI::Shell::{
    ECF_DEFAULT, ECS_ENABLED, ECS_HIDDEN, IEnumExplorerCommand, IExplorerCommand,
    IExplorerCommand_Impl, IFolderView, IShellItem, IShellItemArray, SEE_MASK_FLAG_NO_UI,
    SHELLEXECUTEINFOW, SIGDN_FILESYSPATH, ShellExecuteExW,
};
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use windows::core::{
    BOOL, Error, GUID, HRESULT, IUnknown, Interface, PCWSTR, PWSTR, Ref, Result, implement,
};

/// CLSID shared by `nori-context-menu.manifest` and the generated `AppxManifest.xml`.
pub const CLSID_NORI_CONTEXT_MENU: GUID = GUID::from_u128(0x7b3e2a6c_5d4f_4c8a_9e21_b6a0d83f4c71);

const CLASS_E_NOAGGREGATION: HRESULT = HRESULT(0x80040110u32 as i32);
const CLASS_E_CLASSNOTAVAILABLE: HRESULT = HRESULT(0x80040111u32 as i32);
const MENU_TITLE: &str = "在此处打开 Nori";

#[implement(IExplorerCommand, IObjectWithSite)]
struct ExplorerCommand {
    site: RefCell<Option<IUnknown>>,
}

impl ExplorerCommand {
    fn new() -> Self {
        Self {
            site: RefCell::new(None),
        }
    }
}

impl IExplorerCommand_Impl for ExplorerCommand_Impl {
    fn GetTitle(&self, _items: Ref<IShellItemArray>) -> Result<PWSTR> {
        dup_wide(MENU_TITLE)
    }

    fn GetIcon(&self, _items: Ref<IShellItemArray>) -> Result<PWSTR> {
        let exe = launcher_exe_path().ok_or_else(|| Error::from(E_FAIL))?;
        let mut icon = exe.to_string_lossy().into_owned();
        icon.push_str(",0");
        dup_wide(&icon)
    }

    fn GetToolTip(&self, _items: Ref<IShellItemArray>) -> Result<PWSTR> {
        Err(E_NOTIMPL.into())
    }

    fn GetCanonicalName(&self) -> Result<GUID> {
        Ok(CLSID_NORI_CONTEXT_MENU)
    }

    fn GetState(&self, items: Ref<IShellItemArray>, _slow: BOOL) -> Result<u32> {
        // Keep menu construction cheap: never resolve paths or touch the filesystem here.
        // Background clicks arrive with an empty/null IShellItemArray and must stay enabled.
        if let Some(items) = items.as_ref()
            && let Ok(count) = unsafe { items.GetCount() }
            && count > 1
        {
            return Ok(ECS_HIDDEN.0 as u32);
        }
        Ok(ECS_ENABLED.0 as u32)
    }

    fn Invoke(&self, items: Ref<IShellItemArray>, _pbc: Ref<IBindCtx>) -> Result<()> {
        let folder = {
            let site = self.site.borrow();
            resolve_folder(items, site.as_ref())?
        };
        launch_nori(&folder)
    }

    fn GetFlags(&self) -> Result<u32> {
        Ok(ECF_DEFAULT.0 as u32)
    }

    fn EnumSubCommands(&self) -> Result<IEnumExplorerCommand> {
        Err(E_NOTIMPL.into())
    }
}

impl IObjectWithSite_Impl for ExplorerCommand_Impl {
    fn SetSite(&self, site: Ref<IUnknown>) -> Result<()> {
        *self.site.borrow_mut() = site.cloned();
        Ok(())
    }

    fn GetSite(&self, riid: *const GUID, ppvsite: *mut *mut c_void) -> Result<()> {
        if ppvsite.is_null() {
            return Err(E_POINTER.into());
        }
        unsafe { *ppvsite = null_mut() };
        let site = self.site.borrow().clone();
        let Some(site) = site else {
            return Err(E_FAIL.into());
        };
        if riid.is_null() {
            return Err(E_INVALIDARG.into());
        }
        unsafe { site.query(riid, ppvsite).ok() }
    }
}

#[implement(IClassFactory)]
struct ClassFactory;

impl IClassFactory_Impl for ClassFactory_Impl {
    fn CreateInstance(
        &self,
        outer: Ref<IUnknown>,
        riid: *const GUID,
        ppvobject: *mut *mut c_void,
    ) -> Result<()> {
        if outer.as_ref().is_some() {
            return Err(CLASS_E_NOAGGREGATION.into());
        }
        if ppvobject.is_null() {
            return Err(E_POINTER.into());
        }
        unsafe { *ppvobject = null_mut() };
        if riid.is_null() {
            return Err(E_INVALIDARG.into());
        }
        let command: IExplorerCommand = ExplorerCommand::new().into();
        unsafe { command.query(riid, ppvobject).ok() }
    }

    fn LockServer(&self, _lock: BOOL) -> Result<()> {
        Ok(())
    }
}

/// Resolves the clicked folder. `Directory` selections carry a single shell item;
/// `Directory\Background` selections are empty, so the folder comes from the site's
/// `IFolderView` (the same approach Explorer's shell extensions use).
fn resolve_folder(items: Ref<IShellItemArray>, site: Option<&IUnknown>) -> Result<PathBuf> {
    if let Some(items) = items.as_ref()
        && let Ok(count) = unsafe { items.GetCount() }
    {
        if count == 1 {
            let item = unsafe { items.GetItemAt(0)? };
            let mask = SFGAO_FLAGS(SFGAO_FOLDER.0 | SFGAO_FILESYSTEM.0);
            let attrs = unsafe { item.GetAttributes(mask)? };
            if !attrs.contains(mask) {
                return Err(E_INVALIDARG.into());
            }
            return unsafe { shell_item_path(&item) };
        }
        if count > 1 {
            return Err(E_INVALIDARG.into());
        }
    }

    let Some(site) = site else {
        return Err(E_FAIL.into());
    };
    unsafe {
        let provider = site.cast::<IServiceProvider>()?;
        // SID_SFolderView is IID_IFolderView (see ShObjIdl_core.h).
        let view: IFolderView = provider.QueryService(&IFolderView::IID)?;
        let folder: IShellItem = view.GetFolder()?;
        shell_item_path(&folder)
    }
}

unsafe fn shell_item_path(item: &IShellItem) -> Result<PathBuf> {
    let raw = unsafe { item.GetDisplayName(SIGDN_FILESYSPATH)? };
    if raw.0.is_null() {
        return Err(E_FAIL.into());
    }
    let value = unsafe { pwstr_to_string(raw) };
    unsafe { CoTaskMemFree(Some(raw.0 as *const c_void)) };
    match value {
        Some(path) if !path.is_empty() => Ok(PathBuf::from(path)),
        _ => Err(E_FAIL.into()),
    }
}

fn launcher_exe_path() -> Option<PathBuf> {
    current_module_dir().map(|dir| dir.join("Nori.exe"))
}

fn current_module_dir() -> Option<PathBuf> {
    let mut module = HMODULE::default();
    let address = current_module_dir as *const () as *const u16;
    unsafe {
        GetModuleHandleExW(
            GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
            PCWSTR(address),
            &mut module,
        )
        .ok()?;
        let mut buffer = vec![0u16; 32768];
        let len = GetModuleFileNameW(Some(module), &mut buffer) as usize;
        if len == 0 || len >= buffer.len() {
            return None;
        }
        let path = String::from_utf16_lossy(&buffer[..len]);
        Path::new(&path).parent().map(Path::to_path_buf)
    }
}

fn launch_nori(folder: &Path) -> Result<()> {
    let exe = launcher_exe_path().ok_or_else(|| Error::from(E_FAIL))?;
    if !exe.is_file() {
        return Err(E_FAIL.into());
    }
    let verb = wide_null("open");
    let exe_w = wide_null(&exe.to_string_lossy());
    let params = format!("--cwd {}", quote_arg(&folder.to_string_lossy()));
    let params_w = wide_null(&params);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_FLAG_NO_UI,
        lpVerb: PCWSTR(verb.as_ptr()),
        lpFile: PCWSTR(exe_w.as_ptr()),
        lpParameters: PCWSTR(params_w.as_ptr()),
        nShow: SW_SHOWNORMAL.0,
        ..Default::default()
    };
    unsafe { ShellExecuteExW(&mut info)? };
    Ok(())
}

/// Quotes one Windows command-line argument using the `CommandLineToArgvW` rules,
/// including the trailing-backslash case (e.g. `C:\`).
fn quote_arg(arg: &str) -> String {
    let mut out = String::with_capacity(arg.len() + 2);
    out.push('"');
    let mut backslashes = 0usize;
    for ch in arg.chars() {
        match ch {
            '\\' => backslashes += 1,
            '"' => {
                out.extend(std::iter::repeat_n('\\', backslashes * 2 + 1));
                out.push('"');
                backslashes = 0;
            }
            _ => {
                out.extend(std::iter::repeat_n('\\', backslashes));
                backslashes = 0;
                out.push(ch);
            }
        }
    }
    out.extend(std::iter::repeat_n('\\', backslashes * 2));
    out.push('"');
    out
}

fn wide_null(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

fn dup_wide(value: &str) -> Result<PWSTR> {
    let wide: Vec<u16> = wide_null(value);
    let bytes = wide.len() * size_of::<u16>();
    let raw = unsafe { CoTaskMemAlloc(bytes) } as *mut u16;
    if raw.is_null() {
        return Err(E_OUTOFMEMORY.into());
    }
    unsafe {
        std::ptr::copy_nonoverlapping(wide.as_ptr(), raw, wide.len());
    }
    Ok(PWSTR(raw))
}

unsafe fn pwstr_to_string(value: PWSTR) -> Option<String> {
    if value.0.is_null() {
        return None;
    }
    let mut len = 0usize;
    unsafe {
        while *value.0.add(len) != 0 {
            len += 1;
        }
        let slice = std::slice::from_raw_parts(value.0, len);
        Some(String::from_utf16_lossy(slice))
    }
}

/// COM class factory entry point called by `CoGetClassObject`/Explorer's surrogate.
///
/// # Safety
/// `rclsid` and `riid` must point to valid GUIDs and `ppv` must be a writable out pointer.
#[unsafe(no_mangle)]
pub unsafe extern "system" fn DllGetClassObject(
    rclsid: *const GUID,
    riid: *const GUID,
    ppv: *mut *mut c_void,
) -> HRESULT {
    if ppv.is_null() {
        return E_POINTER;
    }
    unsafe { *ppv = null_mut() };
    let (Some(rclsid), Some(riid)) = (unsafe { rclsid.as_ref() }, unsafe { riid.as_ref() }) else {
        return E_INVALIDARG;
    };
    if *rclsid != CLSID_NORI_CONTEXT_MENU {
        return CLASS_E_CLASSNOTAVAILABLE;
    }
    let factory: IClassFactory = ClassFactory.into();
    unsafe { factory.query(riid, ppv) }
}

#[unsafe(no_mangle)]
pub extern "system" fn DllCanUnloadNow() -> HRESULT {
    // Stay loaded for the lifetime of the Explorer surrogate; this extension is tiny and
    // avoids racing a pending shell callback against FreeLibrary.
    S_FALSE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quotes_spaces_and_trailing_backslashes() {
        assert_eq!(
            quote_arg(r"C:\Users\me\My Folder"),
            r#""C:\Users\me\My Folder""#
        );
        assert_eq!(quote_arg(r"C:\"), r#""C:\\""#);
        assert_eq!(
            quote_arg(r"\\server\share\dir\"),
            r#""\\server\share\dir\\""#
        );
        assert_eq!(quote_arg(r#"a"b"#), r#""a\"b""#);
    }

    #[test]
    fn canonical_name_matches_manifest_clsid() {
        let command: IExplorerCommand = ExplorerCommand::new().into();
        let guid = unsafe { command.GetCanonicalName() }.unwrap();
        assert_eq!(guid, CLSID_NORI_CONTEXT_MENU);
    }

    #[test]
    fn resolves_single_directory_shell_item() {
        use windows::Win32::System::Com::{
            COINIT_APARTMENTTHREADED, CoInitializeEx, CoUninitialize,
        };
        use windows::Win32::UI::Shell::{
            SHCreateItemFromParsingName, SHCreateShellItemArrayFromShellItem,
        };

        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let dir = std::env::temp_dir();
            let wide = wide_null(&dir.to_string_lossy());
            let item: IShellItem =
                SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None::<&IBindCtx>).unwrap();
            let items: IShellItemArray = SHCreateShellItemArrayFromShellItem(&item).unwrap();
            let resolved = resolve_folder(Ref::from(&Some(items)), None).unwrap();
            let resolved_canon = std::fs::canonicalize(&resolved).unwrap();
            let expected_canon = std::fs::canonicalize(&dir).unwrap();
            assert!(
                resolved_canon
                    .to_string_lossy()
                    .eq_ignore_ascii_case(&expected_canon.to_string_lossy()),
                "resolved={resolved:?} expected={dir:?}"
            );
            CoUninitialize();
        }
    }

    #[test]
    fn title_and_state_are_cheap_and_enabled() {
        let command: IExplorerCommand = ExplorerCommand::new().into();
        let title = unsafe { command.GetTitle(None) }.unwrap();
        let text = unsafe { pwstr_to_string(title) }.unwrap();
        unsafe { CoTaskMemFree(Some(title.0 as *const c_void)) };
        assert_eq!(text, MENU_TITLE);
        let state = unsafe { command.GetState(None, false) }.unwrap();
        assert_eq!(state, ECS_ENABLED.0 as u32);
        let flags = unsafe { command.GetFlags() }.unwrap();
        assert_eq!(flags, ECF_DEFAULT.0 as u32);
    }
}
