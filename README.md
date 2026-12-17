<div align="center">

# MeetScribe

**Silent Google Meet Live Transcript & Quick Copy Chrome Extension**

[![Manifest V3](https://img.shields.io/badge/Manifest-V3-2563eb?style=flat-square&logo=googlechrome&logoColor=white)](manifest.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981?style=flat-square)](LICENSE)
[![100% Local](https://img.shields.io/badge/Privacy-100%25%20Local-0f172a?style=flat-square)](#privacy--permissions)

Capture Google Meet Live Captions (`CC`) silently into a sleek, draggable, searchable transcript panel—**no microphone, speaker audio, or API keys required**.

<br />

<img src="assets/preview.png" alt="MeetScribe Floating Panel and Popup Dashboard Preview" width="100%" />

</div>

---

## Why MeetScribe?

Whether you are in **team standups, online lectures, client calls, interviews, or webinars**, MeetScribe keeps a clean, searchable transcript right inside Google Meet—even when you are wearing earphones or have the tab muted.

## Features

- **Silent Caption Capture**: Reads Google Meet's Live Captions directly from the DOM without recording audio or requiring mic permissions.
- **Speaker Badges & Timestamps**: Color-coded speaker initials and timestamps make multi-person discussions easy to scan.
- **1-Click Quick Copy**:
  - Click any entry to copy that line immediately.
  - **`Copy Last`** (`Alt + Shift + C`): Copies the most recent caption turn.
  - **`Last 3`**: Copies the last 3 turns with speaker names for quick context.
  - **`Copy + Prompt`** (`Alt + Shift + G`): Wraps the latest transcript turns in a customizable AI prompt ready for ChatGPT, Claude, Gemini, or Copilot.
- **Built-in AI Prompt Presets**: Switch between **Summarize**, **Action Items**, **Quick Answer / Q&A**, **Explain Simply**, or write your own **Custom** template.
- **Real-Time Search & Auto-Save**: Filter captions by speaker or keyword; transcripts auto-save locally per meeting code (`chrome.storage.local`).
- **TXT & Markdown Export**: Export any session as `.txt` or `.md` from the floating panel or the extension popup dashboard.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `C` *(Google Meet)* | Toggle Google Meet Live Captions |
| `Alt + Shift + C` | Copy last captured caption |
| `Alt + Shift + G` | Copy recent captions wrapped in your active AI prompt |

## Installation (Chrome / Edge / Brave)

1. Clone this repository:
   ```bash
   git clone https://github.com/christianbelencion11-creator/meetscribe-extension.git
   ```
2. Open `chrome://extensions` (or `edge://extensions`) in your browser.
3. Toggle **Developer mode** ON (top-right).
4. Click **Load unpacked** and select the cloned folder.
5. Open any Google Meet call (`https://meet.google.com/...`)—the **MeetScribe** floating panel will appear in the bottom-right corner.

## Usage

1. Click **Enable CC** in the MeetScribe header (or press `C` in Google Meet) to activate Live Captions.
   - *Tip:* Use Google Meet's caption settings (gear icon) to choose the spoken language of your meeting.
2. As participants speak, MeetScribe streams and auto-saves each turn with speaker labels and timestamps.
3. Use the quick-copy buttons, search bar, or **`.txt` / `.md`** export buttons anytime.
4. Click the **MeetScribe** toolbar icon to toggle panel visibility, reset panel position, or search/export past saved meetings.

## Privacy & Permissions

MeetScribe runs **100% locally** inside your browser—no external servers, no telemetry, and no network calls.

- `storage`: Stores saved meeting transcripts, panel position, and prompt settings locally via `chrome.storage.local`.
- `clipboardWrite`: Powers 1-click copy buttons and keyboard shortcuts.
- `https://meet.google.com/*`: Injects the floating caption reader only on Google Meet pages.

## License

Released under the [MIT License](LICENSE).
