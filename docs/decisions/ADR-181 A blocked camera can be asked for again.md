# A blocked camera can be asked for again

2026-12-25 · Accepted

Recording from the camera, the screen and the microphone had only been tried in a
browser. In the desktop app all three work, and one thing did not: WebView2 asks
"wants to use your cameras", and **Block** is for good. It is remembered across
restarts, it never asks again, and unlike a browser it has no page to change the
answer on. Record camera then did nothing at all, without a word.

**Decision.** A refusal says what happened, with the way back.

- In the Windows app the message has **Ask again**. That puts the permission back to
  "not asked" in WebView2's profile (`SetPermissionState`, for the app's own
  origin, camera and microphone) and starts the recording again, so WebView2 asks.
- In a browser it points to the page's own settings.
- When the system itself refuses, asking again cannot help. The message names the
  system's privacy settings, as it does on macOS and Linux.
- Closing the picker of screens is still a choice and says nothing.

The app does not answer the question for the person. It could allow itself
everything, as the page is its own, but a camera that starts without having been
asked for is a surprise nobody wants.

This names two crates the app already had through Tauri, `webview2-com` and
`windows-core`. They must stay at the versions wry uses, or the types no longer
match and the build says so.

**Sharper screen recordings.** Every take was written at 8 Mbit/s. Scrolling text
at 4K came out at 34 dB against what was drawn, and at 38 dB in 1080p. The rate
now grows with the square root of the picture's size, 16 Mbit/s at 4K, which
measures 38 dB as well.

**Checked** in the desktop app: Block, a restart, the message, Ask again, Allow and
a kept take, with Chromium's stand-in camera; a recording of the app's own window,
picked by a switch instead of the picker; a voiceover from the stand-in microphone.
`record-camera.js` checks both refusals.

The macOS build now says why it wants a camera and a microphone
(`src-tauri/Info.plist`). macOS ends an app that asks without that.

## Limits

- No real camera or microphone was used, and nobody clicked through WebView2's
  picker of screens.
- On macOS and Linux there is no Ask again, only the pointer to the settings, and
  recording has not been tried on either.
