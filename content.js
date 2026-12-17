(() => {
  'use strict';

  if (window.__meetScribeInitialized) return;
  window.__meetScribeInitialized = true;

  const PROMPT_PRESETS = {
    summarize: 'Summarize the key points from this meeting excerpt concisely:\n\n{text}',
    actions: 'Extract action items, decisions, and next steps from this meeting excerpt:\n\n{text}',
    qa: 'Answer the following question clearly and concisely:\n\n{text}',
    explain: 'Explain the following excerpt clearly in simple terms:\n\n{text}'
  };

  const DEFAULT_SETTINGS = {
    promptPreset: 'summarize',
    promptTemplate: PROMPT_PRESETS.summarize,
    promptLinesCount: 3,
    autoScroll: true,
    panelCollapsed: false
  };

  const UI_CHROME_STRINGS = new Set([
    'arrow_downward',
    'keyboard_arrow_down',
    'jump to bottom',
    'captions',
    'settings',
    'more_vert',
    'close',
    'closed_caption',
    'format_size'
  ]);

  const state = {
    meetingCode: getMeetingCode(),
    entries: [], // { id, speaker, text, timestamp, createdAt, updatedAt }
    settings: { ...DEFAULT_SETTINGS },
    searchQuery: '',
    ccActive: false,
    captionsContainerFound: false,
    showSettings: false,
    userScrolledUp: false,
    panelPosition: null
  };

  const blockToEntryId = new WeakMap();
  let nextIdCounter = 1;
  let saveTimer = null;
  let captionObserver = null;
  let observedRegion = null;
  let renderScheduled = false;

  // DOM references
  let rootEl = null;
  let listEl = null;
  let statusBadgeEl = null;
  let countEl = null;
  let toastEl = null;
  let settingsDrawerEl = null;
  let searchInputEl = null;

  function getMeetingCode() {
    const match = window.location.pathname.match(/\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);
    if (match) return match[1].toLowerCase();
    const cleaned = window.location.pathname.replace(/[^a-z0-9-_]/gi, '') || 'lobby';
    return `meet-${cleaned}`;
  }

  function storageKeyForMeeting(code) {
    return `meetscribe_transcript_${code}`;
  }

  function legacyStorageKeyForMeeting(code) {
    return `meetrecite_transcript_${code}`;
  }

  function formatTime(date = new Date()) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function cleanText(str) {
    return (str || '').replace(/\s+/g, ' ').trim();
  }

  function isUiChromeText(str) {
    const lower = cleanText(str).toLowerCase();
    if (!lower) return true;
    return UI_CHROME_STRINGS.has(lower);
  }

  // Load settings and saved transcript for this meeting (supports legacy keys)
  async function loadPersistedState() {
    try {
      const key = storageKeyForMeeting(state.meetingCode);
      const legacyKey = legacyStorageKeyForMeeting(state.meetingCode);
      const data = await chrome.storage.local.get([
        'meetscribe_settings',
        'meetrecite_settings',
        key,
        legacyKey,
        'meetscribe_panel_pos',
        'meetrecite_panel_pos'
      ]);

      const savedSettings = data.meetscribe_settings || data.meetrecite_settings;
      if (savedSettings) {
        state.settings = { ...DEFAULT_SETTINGS, ...savedSettings };
        if (savedSettings.chatgptLinesCount && !savedSettings.promptLinesCount) {
          state.settings.promptLinesCount = savedSettings.chatgptLinesCount;
        }
      }

      const savedTranscript = data[key] || data[legacyKey];
      if (savedTranscript && Array.isArray(savedTranscript.entries)) {
        state.entries = savedTranscript.entries;
        const maxNum = state.entries.reduce((max, e) => {
          const n = parseInt(String(e.id).split('_').pop(), 10);
          return Number.isFinite(n) && n > max ? n : max;
        }, 0);
        nextIdCounter = maxNum + 1;
      }

      const savedPos = data.meetscribe_panel_pos || data.meetrecite_panel_pos;
      if (savedPos) {
        state.panelPosition = savedPos;
      }
    } catch (err) {
      console.warn('[MeetScribe] Failed to load storage:', err);
    }
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try {
        const key = storageKeyForMeeting(state.meetingCode);
        const payload = {
          meetingCode: state.meetingCode,
          url: window.location.href,
          updatedAt: Date.now(),
          entries: state.entries.slice(-2000)
        };
        await chrome.storage.local.set({ [key]: payload });
      } catch (err) {
        console.warn('[MeetScribe] Save error:', err);
      }
    }, 400);
  }

  async function saveSettings() {
    try {
      await chrome.storage.local.set({ meetscribe_settings: state.settings });
    } catch (err) {
      console.warn('[MeetScribe] Settings save error:', err);
    }
  }

  // Locate Google Meet's Live Captions DOM region
  function findCaptionsRegion() {
    const candidates = [
      ...document.querySelectorAll('div[role="region"][aria-label*="caption" i]'),
      ...document.querySelectorAll('div[role="region"][aria-label*="subtitle" i]'),
      ...document.querySelectorAll('div[role="region"][aria-label*="mga caption" i]'),
      ...document.querySelectorAll('.a4cQT'),
      ...document.querySelectorAll('[jsname="dsyhDe"]')
    ];

    for (const el of candidates) {
      if (rootEl && rootEl.contains(el)) continue;
      if (el.offsetParent !== null || el.getClientRects().length > 0 || el.textContent.trim().length > 0) {
        return el;
      }
    }
    return null;
  }

  function findCaptionsToggleButton() {
    const buttons = Array.from(document.querySelectorAll('button[aria-label], button[data-tooltip-id]'));
    return buttons.find((btn) => {
      if (rootEl && rootEl.contains(btn)) return false;
      const label = (btn.getAttribute('aria-label') || '').toLowerCase();
      return (
        label.includes('turn on captions') ||
        label.includes('turn off captions') ||
        label.includes('captions') ||
        label.includes('mga caption') ||
        label.includes('subtitles')
      );
    });
  }

  function isMeetCcEnabled() {
    const btn = findCaptionsToggleButton();
    if (btn) {
      const pressed = btn.getAttribute('aria-pressed');
      if (pressed === 'true') return true;
      const label = (btn.getAttribute('aria-label') || '').toLowerCase();
      if (label.includes('turn off captions')) return true;
    }
    return Boolean(findCaptionsRegion());
  }

  function toggleMeetCaptions() {
    const btn = findCaptionsToggleButton();
    if (btn) {
      btn.click();
      setTimeout(checkCaptionRegionAndScan, 350);
      return true;
    }
    showToast('Press "C" in Google Meet to toggle Captions', true);
    return false;
  }

  // Extract speaker and spoken text from a caption turn DOM block
  function extractTurnFromBlock(blockEl) {
    if (!blockEl || (rootEl && rootEl.contains(blockEl))) return null;
    if (blockEl.tagName === 'BUTTON' || blockEl.getAttribute('role') === 'button') return null;

    let speaker = '';
    let text = '';

    const speakerEl = blockEl.querySelector('.NWpY1d, .KcIKyf, [data-sender-name]');
    if (speakerEl) {
      speaker = cleanText(speakerEl.textContent);
    }

    const textNodes = blockEl.querySelectorAll('.ygicle, .bh44bd, .VbkSUe, [jsname="tgaKEf"]');
    if (textNodes.length > 0) {
      const parts = [];
      textNodes.forEach((node) => {
        const t = cleanText(node.textContent);
        if (t && !isUiChromeText(t)) parts.push(t);
      });
      text = cleanText(parts.join(' '));
    }

    // Structural fallback if Meet's obfuscated class names change
    if (!text) {
      const clone = blockEl.cloneNode(true);
      clone.querySelectorAll('button, [role="button"], i, svg, .google-material-icons').forEach((n) => n.remove());

      const img = blockEl.querySelector('img');
      if (!speaker && img) {
        const alt = cleanText(img.getAttribute('alt'));
        if (alt && alt.length < 60) speaker = alt;
      }

      const spans = Array.from(clone.querySelectorAll('span, div, p')).filter((el) => {
        if (el.children.length > 0) return false;
        const val = cleanText(el.textContent);
        return val.length > 0 && !isUiChromeText(val);
      });

      if (spans.length > 0) {
        const lines = [];
        for (const s of spans) {
          const t = cleanText(s.textContent);
          if (!t) continue;
          if (!speaker && lines.length === 0 && spans.length >= 2 && t.length <= 45) {
            speaker = t;
          } else {
            lines.push(t);
          }
        }
        text = cleanText(lines.join(' '));
      } else {
        const raw = cleanText(clone.textContent);
        if (raw && !isUiChromeText(raw)) {
          if (speaker && raw.startsWith(speaker)) {
            text = cleanText(raw.slice(speaker.length));
          } else {
            text = raw;
          }
        }
      }
    }

    if (!text || isUiChromeText(text)) return null;
    if (!speaker) speaker = 'Speaker';

    if (text.toLowerCase().startsWith(speaker.toLowerCase() + ':')) {
      text = cleanText(text.slice(speaker.length + 1));
    }

    return { speaker, text };
  }

  function findTurnBlocks(regionEl) {
    const known = Array.from(regionEl.querySelectorAll('.nMcdL'));
    if (known.length > 0) {
      return known.filter((el) => !rootEl || !rootEl.contains(el));
    }

    // Structural fallback: each speaker turn typically has 1 avatar <img>
    const imgs = Array.from(regionEl.querySelectorAll('img')).filter(
      (img) => !rootEl || !rootEl.contains(img)
    );
    if (imgs.length > 0) {
      const blocks = new Set();
      for (const img of imgs) {
        let cur = img.parentElement;
        while (cur && cur !== regionEl) {
          const parent = cur.parentElement;
          if (!parent || parent === regionEl || parent.querySelectorAll('img').length > 1) {
            if (cleanText(cur.textContent).length > 0) {
              blocks.add(cur);
            }
            break;
          }
          cur = parent;
        }
      }
      if (blocks.size > 0) return Array.from(blocks);
    }

    const direct = Array.from(regionEl.children).filter(
      (child) => child.tagName !== 'BUTTON' && cleanText(child.textContent).length > 0
    );
    return direct.length > 0 ? direct : [regionEl];
  }

  function upsertEntryFromBlock(blockEl, speaker, text) {
    const now = Date.now();
    const existingId = blockToEntryId.get(blockEl);

    if (existingId) {
      const entry = state.entries.find((e) => e.id === existingId);
      if (entry) {
        if (entry.text !== text || entry.speaker !== speaker) {
          entry.speaker = speaker;
          entry.text = text;
          entry.updatedAt = now;
          scheduleRender();
          scheduleSave();
        }
        return;
      }
    }

    const lastEntry = state.entries[state.entries.length - 1];
    if (
      lastEntry &&
      lastEntry.speaker === speaker &&
      now - lastEntry.updatedAt < 25000 &&
      (text.startsWith(lastEntry.text) ||
        lastEntry.text.startsWith(text) ||
        (text.length > 15 && lastEntry.text.includes(text)))
    ) {
      if (text.length >= lastEntry.text.length) {
        lastEntry.text = text;
      }
      lastEntry.updatedAt = now;
      blockToEntryId.set(blockEl, lastEntry.id);
      scheduleRender();
      scheduleSave();
      return;
    }

    const id = `${state.meetingCode}_${nextIdCounter++}`;
    const entry = {
      id,
      speaker,
      text,
      timestamp: formatTime(new Date(now)),
      createdAt: now,
      updatedAt: now
    };
    state.entries.push(entry);
    blockToEntryId.set(blockEl, id);
    scheduleRender();
    scheduleSave();
  }

  function scanCaptionsRegion(regionEl) {
    if (!regionEl) return;
    const blocks = findTurnBlocks(regionEl);
    for (const block of blocks) {
      const parsed = extractTurnFromBlock(block);
      if (parsed && parsed.text) {
        upsertEntryFromBlock(block, parsed.speaker, parsed.text);
      }
    }
  }

  function attachCaptionObserver(regionEl) {
    if (observedRegion === regionEl && captionObserver) return;
    if (captionObserver) {
      captionObserver.disconnect();
      captionObserver = null;
    }
    observedRegion = regionEl;
    if (!regionEl) return;

    scanCaptionsRegion(regionEl);

    captionObserver = new MutationObserver(() => {
      scanCaptionsRegion(regionEl);
    });

    captionObserver.observe(regionEl, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  function checkCaptionRegionAndScan() {
    const currentCode = getMeetingCode();
    if (currentCode !== state.meetingCode) {
      state.meetingCode = currentCode;
      state.entries = [];
      loadPersistedState().then(() => render());
    }

    const region = findCaptionsRegion();
    const ccOn = isMeetCcEnabled();
    const changed =
      state.captionsContainerFound !== Boolean(region) || state.ccActive !== ccOn;

    state.captionsContainerFound = Boolean(region);
    state.ccActive = ccOn;

    if (region) {
      attachCaptionObserver(region);
    } else if (observedRegion) {
      if (captionObserver) captionObserver.disconnect();
      captionObserver = null;
      observedRegion = null;
    }

    if (changed) updateStatusBadge();
  }

  // Clipboard helpers
  async function copyTextToClipboard(text, label = 'Copied!') {
    if (!text) {
      showToast('No transcript captured yet', true);
      return false;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (ok) {
          showToast(label);
          return true;
        }
      } catch (e) {
        console.error('[MeetScribe] Copy failed:', e);
      }
      showToast('Copy failed — click inside page first', true);
      return false;
    }
  }

  function getLastEntriesText(count = 1, includeSpeaker = false) {
    if (state.entries.length === 0) return '';
    const slice = state.entries.slice(-count);
    return slice
      .map((e) => (includeSpeaker ? `${e.speaker}: ${e.text}` : e.text))
      .join('\n');
  }

  function buildPromptText(rawText) {
    const tpl = state.settings.promptTemplate || DEFAULT_SETTINGS.promptTemplate;
    return tpl.includes('{text}') ? tpl.replace('{text}', rawText) : `${tpl}\n\n${rawText}`;
  }

  function copyLastTurn() {
    const text = getLastEntriesText(1, false);
    copyTextToClipboard(text, 'Copied last line!');
  }

  function copyLastMultiple(n = 3) {
    const text = getLastEntriesText(n, true);
    copyTextToClipboard(text, `Copied last ${Math.min(n, state.entries.length)} lines!`);
  }

  function copyWithPrompt(customText = null) {
    const raw =
      customText ||
      getLastEntriesText(state.settings.promptLinesCount || 3, true);
    if (!raw) {
      showToast('No transcript captured yet', true);
      return;
    }
    copyTextToClipboard(buildPromptText(raw), 'Copied with AI prompt!');
  }

  function formatTranscriptAsText() {
    const header = [
      `Google Meet Transcript (${state.meetingCode})`,
      `Date: ${new Date().toLocaleString()}`,
      `Entries: ${state.entries.length}`,
      '='.repeat(50),
      ''
    ].join('\n');

    const body = state.entries
      .map((e) => `[${e.timestamp}] ${e.speaker}: ${e.text}`)
      .join('\n');

    return header + body;
  }

  function formatTranscriptAsMarkdown() {
    const header = [
      `# Google Meet Transcript: \`${state.meetingCode}\``,
      '',
      `- **Date:** ${new Date().toLocaleString()}`,
      `- **Entries:** ${state.entries.length}`,
      '',
      '---',
      ''
    ].join('\n');

    const body = state.entries
      .map((e) => `- **[${e.timestamp}] ${e.speaker}:** ${e.text}`)
      .join('\n');

    return header + body;
  }

  function downloadTranscript(format = 'txt') {
    if (state.entries.length === 0) {
      showToast('No transcript to export yet', true);
      return;
    }
    const isMd = format === 'md';
    const content = isMd ? formatTranscriptAsMarkdown() : formatTranscriptAsText();
    const mime = isMd ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
    const ext = isMd ? 'md' : 'txt';

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateStamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    a.download = `meet-transcript-${state.meetingCode}-${dateStamp}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported .${ext} file!`);
  }

  async function clearTranscript() {
    if (state.entries.length === 0) return;
    state.entries = [];
    try {
      await chrome.storage.local.remove([
        storageKeyForMeeting(state.meetingCode),
        legacyStorageKeyForMeeting(state.meetingCode)
      ]);
    } catch (e) {
      console.warn('[MeetScribe] Clear storage error:', e);
    }
    render();
    showToast('Transcript cleared');
  }

  // UI Construction
  function showToast(msg, isWarn = false) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.toggle('ms-toast-warn', isWarn);
    toastEl.classList.add('ms-toast-visible');
    clearTimeout(toastEl._timer);
    toastEl._timer = setTimeout(() => {
      toastEl.classList.remove('ms-toast-visible');
    }, 2000);
  }

  function updateStatusBadge() {
    if (!statusBadgeEl) return;
    if (state.captionsContainerFound || state.ccActive) {
      statusBadgeEl.className = 'ms-status ms-status-on';
      statusBadgeEl.innerHTML = '<span class="ms-dot"></span> CC: ON';
      statusBadgeEl.title = 'Live captions active — capturing silently';
    } else {
      statusBadgeEl.className = 'ms-status ms-status-off';
      statusBadgeEl.innerHTML = '<span class="ms-dot"></span> Enable CC';
      statusBadgeEl.title = 'Click to turn on Google Meet Live Captions';
    }
  }

  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    requestAnimationFrame(() => {
      renderScheduled = false;
      render();
    });
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function render() {
    if (!listEl || !countEl) return;

    const query = state.searchQuery.trim().toLowerCase();
    const filtered = query
      ? state.entries.filter(
          (e) =>
            e.text.toLowerCase().includes(query) ||
            e.speaker.toLowerCase().includes(query)
        )
      : state.entries;

    countEl.textContent = `${state.entries.length} line${state.entries.length === 1 ? '' : 's'}`;

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="ms-empty">
          <div class="ms-empty-title">${
            query
              ? 'No matching lines found'
              : state.ccActive
              ? 'Listening silently...'
              : 'Captions (CC) are OFF'
          }</div>
          <div class="ms-empty-sub">${
            query
              ? 'Try another search keyword or speaker name.'
              : state.ccActive
              ? 'Spoken captions will appear and auto-save here automatically — no speaker or mic needed.'
              : 'Click "Enable CC" above (or press C in Meet) to start capturing the live transcript.'
          }</div>
        </div>
      `;
      return;
    }

    const wasNearBottom =
      listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 60;

    const visible = filtered.slice(-250);
    const html = visible
      .map((entry, idx) => {
        const isLatest = idx === visible.length - 1 && !query;
        return `
          <div class="ms-item ${isLatest ? 'ms-item-latest' : ''}" data-id="${escapeHtml(entry.id)}" title="Click to copy this line">
            <div class="ms-item-meta">
              <span class="ms-speaker">${escapeHtml(entry.speaker)}</span>
              <span class="ms-time">${escapeHtml(entry.timestamp)}</span>
              <div class="ms-item-actions">
                <button class="ms-mini-btn ms-mini-copy" data-action="copy" data-id="${escapeHtml(entry.id)}" title="Copy text">Copy</button>
                <button class="ms-mini-btn ms-mini-ai" data-action="prompt" data-id="${escapeHtml(entry.id)}" title="Copy with AI prompt">AI</button>
              </div>
            </div>
            <div class="ms-text">${escapeHtml(entry.text)}</div>
          </div>
        `;
      })
      .join('');

    listEl.innerHTML = html;

    if (state.settings.autoScroll && (wasNearBottom || !state.userScrolledUp)) {
      listEl.scrollTop = listEl.scrollHeight;
    }
  }

  function createUI() {
    if (document.getElementById('meetscribe-root')) return;

    rootEl = document.createElement('div');
    rootEl.id = 'meetscribe-root';
    if (state.settings.panelCollapsed) {
      rootEl.classList.add('ms-collapsed');
    }

    if (state.panelPosition && typeof state.panelPosition.left === 'number') {
      rootEl.style.left = `${state.panelPosition.left}px`;
      rootEl.style.top = `${state.panelPosition.top}px`;
      rootEl.style.right = 'auto';
      rootEl.style.bottom = 'auto';
    }

    rootEl.innerHTML = `
      <div class="ms-header" id="ms-drag-handle">
        <div class="ms-brand">
          <span class="ms-logo">MS</span>
          <span class="ms-title">MeetScribe</span>
        </div>
        <div class="ms-header-right">
          <button class="ms-status ms-status-off" id="ms-status-btn" title="Toggle Google Meet Captions">
            <span class="ms-dot"></span> Enable CC
          </button>
          <button class="ms-icon-btn" id="ms-settings-btn" title="Prompt Presets &amp; Settings">&#9881;</button>
          <button class="ms-icon-btn" id="ms-collapse-btn" title="Minimize / Expand">${
            state.settings.panelCollapsed ? '+' : '&minus;'
          }</button>
        </div>
      </div>

      <div class="ms-body">
        <div class="ms-quickbar">
          <button class="ms-qbtn ms-qbtn-primary" id="ms-copy-last" title="Shortcut: Alt + Shift + C">Copy Last</button>
          <button class="ms-qbtn" id="ms-copy-3" title="Copy last 3 lines with speakers">Last 3</button>
          <button class="ms-qbtn ms-qbtn-ai" id="ms-copy-prompt" title="Shortcut: Alt + Shift + G">Copy + Prompt</button>
        </div>

        <div class="ms-settings" id="ms-settings-drawer" style="display:none;">
          <div class="ms-settings-row" style="margin-top:0; margin-bottom:6px;">
            <label class="ms-label-inline">
              Preset:
              <select id="ms-preset-select" class="ms-select">
                <option value="summarize">Summarize</option>
                <option value="actions">Action Items</option>
                <option value="qa">Quick Answer / Q&amp;A</option>
                <option value="explain">Explain Simply</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            <label class="ms-label-inline">
              Lines:
              <select id="ms-prompt-lines" class="ms-select">
                <option value="1">Last 1</option>
                <option value="2">Last 2</option>
                <option value="3">Last 3</option>
                <option value="5">Last 5</option>
                <option value="10">Last 10</option>
              </select>
            </label>
          </div>
          <label class="ms-label">Prompt Template (use <code>{text}</code>):</label>
          <textarea class="ms-textarea" id="ms-prompt-input" rows="3"></textarea>
          <div class="ms-settings-row">
            <label class="ms-label-inline">
              <input type="checkbox" id="ms-autoscroll-chk" /> Auto-scroll
            </label>
            <span class="ms-shortcut-hint"><b>Alt+Shift+C</b> Copy &bull; <b>Alt+Shift+G</b> Prompt</span>
          </div>
        </div>

        <div class="ms-search-row">
          <input type="text" class="ms-search" id="ms-search-input" placeholder="Search speaker or transcript..." />
        </div>

        <div class="ms-list" id="ms-list"></div>

        <div class="ms-footer">
          <span class="ms-count" id="ms-count">0 lines</span>
          <div class="ms-footer-actions">
            <button class="ms-fbtn" id="ms-copy-all" title="Copy entire transcript">Copy All</button>
            <button class="ms-fbtn" id="ms-save-txt" title="Download as plain text (.txt)">.txt</button>
            <button class="ms-fbtn" id="ms-save-md" title="Download as Markdown (.md)">.md</button>
            <button class="ms-fbtn ms-fbtn-danger" id="ms-clear" title="Clear current meeting transcript">Clear</button>
          </div>
        </div>
      </div>

      <div class="ms-toast" id="ms-toast">Copied!</div>
    `;

    document.body.appendChild(rootEl);

    listEl = rootEl.querySelector('#ms-list');
    statusBadgeEl = rootEl.querySelector('#ms-status-btn');
    countEl = rootEl.querySelector('#ms-count');
    toastEl = rootEl.querySelector('#ms-toast');
    settingsDrawerEl = rootEl.querySelector('#ms-settings-drawer');
    searchInputEl = rootEl.querySelector('#ms-search-input');

    const presetSelect = rootEl.querySelector('#ms-preset-select');
    const promptInput = rootEl.querySelector('#ms-prompt-input');
    const promptLinesSelect = rootEl.querySelector('#ms-prompt-lines');
    const autoScrollChk = rootEl.querySelector('#ms-autoscroll-chk');

    presetSelect.value = state.settings.promptPreset || 'summarize';
    promptInput.value = state.settings.promptTemplate;
    promptLinesSelect.value = String(state.settings.promptLinesCount || 3);
    autoScrollChk.checked = state.settings.autoScroll !== false;

    presetSelect.addEventListener('change', () => {
      const preset = presetSelect.value;
      state.settings.promptPreset = preset;
      if (PROMPT_PRESETS[preset]) {
        state.settings.promptTemplate = PROMPT_PRESETS[preset];
        promptInput.value = state.settings.promptTemplate;
      }
      saveSettings();
    });

    promptInput.addEventListener('input', () => {
      state.settings.promptTemplate = promptInput.value;
      const matchingPreset = Object.entries(PROMPT_PRESETS).find(
        ([, val]) => val === promptInput.value
      );
      state.settings.promptPreset = matchingPreset ? matchingPreset[0] : 'custom';
      presetSelect.value = state.settings.promptPreset;
      saveSettings();
    });

    promptLinesSelect.addEventListener('change', () => {
      state.settings.promptLinesCount = parseInt(promptLinesSelect.value, 10) || 3;
      saveSettings();
    });

    autoScrollChk.addEventListener('change', () => {
      state.settings.autoScroll = autoScrollChk.checked;
      saveSettings();
    });

    statusBadgeEl.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMeetCaptions();
    });

    rootEl.querySelector('#ms-settings-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      state.showSettings = !state.showSettings;
      settingsDrawerEl.style.display = state.showSettings ? 'block' : 'none';
    });

    const collapseBtn = rootEl.querySelector('#ms-collapse-btn');
    collapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.settings.panelCollapsed = !state.settings.panelCollapsed;
      rootEl.classList.toggle('ms-collapsed', state.settings.panelCollapsed);
      collapseBtn.innerHTML = state.settings.panelCollapsed ? '+' : '&minus;';
      saveSettings();
    });

    rootEl.querySelector('#ms-copy-last').addEventListener('click', copyLastTurn);
    rootEl.querySelector('#ms-copy-3').addEventListener('click', () => copyLastMultiple(3));
    rootEl.querySelector('#ms-copy-prompt').addEventListener('click', () => copyWithPrompt());

    rootEl.querySelector('#ms-copy-all').addEventListener('click', () => {
      const full = state.entries
        .map((e) => `[${e.timestamp}] ${e.speaker}: ${e.text}`)
        .join('\n');
      copyTextToClipboard(full, 'Copied full transcript!');
    });
    rootEl.querySelector('#ms-save-txt').addEventListener('click', () => downloadTranscript('txt'));
    rootEl.querySelector('#ms-save-md').addEventListener('click', () => downloadTranscript('md'));
    rootEl.querySelector('#ms-clear').addEventListener('click', clearTranscript);

    searchInputEl.addEventListener('input', () => {
      state.searchQuery = searchInputEl.value;
      render();
    });

    // Prevent Google Meet global hotkeys (e.g., 'c' or 'm') while typing inside panel controls
    rootEl.addEventListener('keydown', (e) => {
      if (
        e.target.tagName === 'INPUT' ||
        e.target.tagName === 'TEXTAREA' ||
        e.target.tagName === 'SELECT'
      ) {
        e.stopPropagation();
      }
    });

    listEl.addEventListener('scroll', () => {
      const nearBottom =
        listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 40;
      state.userScrolledUp = !nearBottom;
    });

    listEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      const itemEl = e.target.closest('.ms-item');
      if (!itemEl) return;
      const id = btn ? btn.dataset.id : itemEl.dataset.id;
      const entry = state.entries.find((x) => x.id === id);
      if (!entry) return;

      if (btn && btn.dataset.action === 'prompt') {
        copyWithPrompt(`${entry.speaker}: ${entry.text}`);
      } else {
        copyTextToClipboard(entry.text, 'Copied line!');
      }
    });

    enableDrag(rootEl.querySelector('#ms-drag-handle'));
    updateStatusBadge();
    render();
  }

  function enableDrag(handleEl) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;

    handleEl.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = rootEl.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      rootEl.style.right = 'auto';
      rootEl.style.bottom = 'auto';
      rootEl.style.left = `${origLeft}px`;
      rootEl.style.top = `${origTop}px`;
      e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const maxLeft = Math.max(0, window.innerWidth - rootEl.offsetWidth);
      const maxTop = Math.max(0, window.innerHeight - 48);
      const newLeft = Math.min(maxLeft, Math.max(0, origLeft + dx));
      const newTop = Math.min(maxTop, Math.max(0, origTop + dy));
      rootEl.style.left = `${newLeft}px`;
      rootEl.style.top = `${newTop}px`;
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      const rect = rootEl.getBoundingClientRect();
      state.panelPosition = { left: rect.left, top: rect.top };
      chrome.storage.local.set({ meetscribe_panel_pos: state.panelPosition }).catch(() => {});
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && e.code === 'KeyC') {
      e.preventDefault();
      copyLastTurn();
    } else if (e.altKey && e.shiftKey && e.code === 'KeyG') {
      e.preventDefault();
      copyWithPrompt();
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return;
    if (msg.type === 'MEETSCRIBE_TOGGLE_PANEL' || msg.type === 'MEETRECITE_TOGGLE_PANEL') {
      if (rootEl) {
        const hidden = rootEl.style.display === 'none';
        rootEl.style.display = hidden ? 'flex' : 'none';
        sendResponse({ visible: hidden });
      }
    } else if (msg.type === 'MEETSCRIBE_RESET_POS' || msg.type === 'MEETRECITE_RESET_POS') {
      if (rootEl) {
        rootEl.style.left = '';
        rootEl.style.top = '';
        rootEl.style.right = '16px';
        rootEl.style.bottom = '84px';
        rootEl.style.display = 'flex';
        chrome.storage.local.remove(['meetscribe_panel_pos', 'meetrecite_panel_pos']).catch(() => {});
        sendResponse({ ok: true });
      }
    }
  });

  async function init() {
    await loadPersistedState();
    createUI();
    checkCaptionRegionAndScan();
    setInterval(checkCaptionRegionAndScan, 1500);
  }

  init();
})();
