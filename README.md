# MeetScribe — Live Google Meet Transcript & Quick Copy

A lightweight **Manifest V3 Chrome Extension** that silently captures Google Meet Live Captions (`CC`) into a draggable, searchable, auto-saved transcript panel—**no microphone, speaker audio, or external API keys required**.

Built for universal use across team meetings, lectures, interviews, webinars, and study sessions.

## Features

- **Silent Caption Capture**: Reads Google Meet's live captions directly from the page—works even when using earphones or with the Meet tab muted.
- **Speaker & Timestamp Tracking**: Groups utterances by speaker with local timestamps and live updates.
- **1-Click Quick Copy**:
  - Click any line to copy it immediately.
  - **`Copy Last`** (`Alt + Shift + C`): Copies the most recent spoken line.
  - **`Last 3`**: Copies the last 3 turns with speaker names for quick context.
  - **`Copy + Prompt`** (`Alt + Shift + G`): Wraps the latest transcript lines in a customizable prompt template ready to paste into ChatGPT, Claude, Gemini, or any AI assistant.
- **Built-in Prompt Presets**: Switch between **Summarize**, **Action Items**, **Quick Answer / Q&A**, **Explain Simply**, or your own **Custom** prompt.
- **Search & Auto-Save**: Filter captured captions by speaker or keyword in real time; transcripts auto-save locally per meeting code (`chrome.storage.local`).
- **TXT & Markdown Export**: Export the full transcript as `.txt` or `.md` directly from the floating panel or the extension popup.
- **100% Local & Private**: Zero backend servers, zero tracking—all data stays in your browser.

## Installation (Chrome / Edge / Brave)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/christianbelencion11-creator/meetscribe-extension.git
   ```
2. Open `chrome://extensions` (or `edge://extensions`) in your browser.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the cloned project folder.
5. Join or open a Google Meet call (`https://meet.google.com/...`)—the **MeetScribe** panel appears in the bottom-right corner.

## Usage

1. Click **Enable CC** in the MeetScribe header (or press `C` in Google Meet) to turn on Live Captions.
   - *Tip:* Use Google Meet's caption settings gear icon to pick the spoken language of your meeting.
2. As participants speak, lines appear and auto-save inside the panel.
3. Use the quick-action buttons or keyboard shortcuts (`Alt + Shift + C` / `Alt + Shift + G`) to copy excerpts, or click **`.txt`** / **`.md`** to export.
4. Click the **MeetScribe** toolbar icon anytime to show/hide the panel, reset its position, or manage saved meeting transcripts.

## Permissions

- `storage`: Saves your transcript history, panel position, and prompt preferences locally in your browser.
- `clipboardWrite`: Enables 1-click copy buttons and keyboard shortcuts.
- Host access (`https://meet.google.com/*`): Runs the floating caption reader only on Google Meet pages.

## License

[MIT](LICENSE)
