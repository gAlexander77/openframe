//! Cameras and microphones (ADR-181). WebView2 asks before the page may use
//! them and remembers the answer. It has no page to change one on, so a
//! single "Block" would be for good: this has it ask again.

/// Forget what was answered, so that the next recording asks.
#[tauri::command]
pub async fn devices_ask_again(window: tauri::WebviewWindow) -> Result<(), String> {
    #[cfg(windows)]
    {
        let origin = window
            .url()
            .map_err(|e| e.to_string())?
            .origin()
            .ascii_serialization();
        let (tell, told) = std::sync::mpsc::channel();
        window
            .with_webview(move |webview| {
                if let Err(e) = forget(&webview, &origin, &tell) {
                    let _ = tell.send(Err(e.to_string()));
                }
            })
            .map_err(|e| e.to_string())?;
        let wait = move || {
            KINDS.iter().try_for_each(|_| {
                told.recv_timeout(std::time::Duration::from_secs(5))
                    .unwrap_or_else(|_| Err("WebView2 did not answer".into()))
            })
        };
        tauri::async_runtime::spawn_blocking(wait)
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        Err("only WebView2 can be asked to".into())
    }
}

#[cfg(windows)]
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Profile4, ICoreWebView2_13, COREWEBVIEW2_PERMISSION_KIND_CAMERA,
    COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_STATE_DEFAULT,
};

#[cfg(windows)]
const KINDS: [webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_PERMISSION_KIND; 2] = [
    COREWEBVIEW2_PERMISSION_KIND_CAMERA,
    COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
];

/// Tells once for each kind when it is done.
#[cfg(windows)]
fn forget(
    webview: &tauri::webview::PlatformWebview,
    origin: &str,
    tell: &std::sync::mpsc::Sender<Result<(), String>>,
) -> windows_core::Result<()> {
    use webview2_com::SetPermissionStateCompletedHandler;
    use windows_core::{Interface, HSTRING};
    let origin = HSTRING::from(origin);
    // SAFETY: COM calls on the live webview, on the thread that owns it.
    unsafe {
        let page = webview.controller().CoreWebView2()?;
        let profile: ICoreWebView2Profile4 = page.cast::<ICoreWebView2_13>()?.Profile()?.cast()?;
        for kind in KINDS {
            let tell = tell.clone();
            let done = SetPermissionStateCompletedHandler::create(Box::new(move |result| {
                let _ = tell.send(result.map_err(|e| e.to_string()));
                Ok(())
            }));
            profile.SetPermissionState(
                kind,
                &origin,
                COREWEBVIEW2_PERMISSION_STATE_DEFAULT,
                &done,
            )?;
        }
    }
    Ok(())
}
