(() => {
  'use strict';

  const savedListEl = document.getElementById('saved-list');
  const savedCountEl = document.getElementById('saved-count');
  const searchInputEl = document.getElementById('saved-search');
  const toggleBtn = document.getElementById('btn-toggle-panel');
  const resetBtn = document.getElementById('btn-reset-pos');

  let allRecords = [];

  async function sendToActiveMeetTab(message) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id || !tab.url || !tab.url.startsWith('https://meet.google.com/')) {
        return null;
      }
      return await chrome.tabs.sendMessage(tab.id, message);
    } catch {
      return null;
    }
  }

  function flashButtonLabel(btn, tempText, originalHtml) {
    btn.textContent = tempText;
    setTimeout(() => {
      btn.innerHTML = originalHtml;
    }, 1500);
  }

  const toggleOriginalHtml = toggleBtn.innerHTML;
  const resetOriginalHtml = resetBtn.innerHTML;

  toggleBtn.addEventListener('click', async () => {
    const res = await sendToActiveMeetTab({ type: 'MEETSCRIBE_TOGGLE_PANEL' });
    if (!res) {
      flashButtonLabel(toggleBtn, 'Open a Meet tab first', toggleOriginalHtml);
    }
  });

  resetBtn.addEventListener('click', async () => {
    const res = await sendToActiveMeetTab({ type: 'MEETSCRIBE_RESET_POS' });
    if (!res) {
      flashButtonLabel(resetBtn, 'Open a Meet tab first', resetOriginalHtml);
    }
  });

  function formatTranscript(record, format = 'txt') {
    if (format === 'md') {
      const header = [
        `# Google Meet Transcript: \`${record.meetingCode}\``,
        '',
        `- **Updated:** ${new Date(record.updatedAt).toLocaleString()}`,
        `- **Entries:** ${record.entries.length}`,
        '',
        '---',
        ''
      ].join('\n');
      const body = record.entries
        .map((e) => `- **[${e.timestamp}] ${e.speaker}:** ${e.text}`)
        .join('\n');
      return header + body;
    }

    const header = [
      `Google Meet Transcript (${record.meetingCode})`,
      `Updated: ${new Date(record.updatedAt).toLocaleString()}`,
      `Entries: ${record.entries.length}`,
      '='.repeat(50),
      ''
    ].join('\n');
    const body = record.entries
      .map((e) => `[${e.timestamp}] ${e.speaker}: ${e.text}`)
      .join('\n');
    return header + body;
  }

  function downloadRecord(record, format = 'txt') {
    const isMd = format === 'md';
    const content = formatTranscript(record, format);
    const mime = isMd ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
    const ext = isMd ? 'md' : 'txt';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meet-transcript-${record.meetingCode}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderList() {
    const q = (searchInputEl.value || '').trim().toLowerCase();
    const filtered = q
      ? allRecords.filter(
          (rec) =>
            rec.meetingCode.toLowerCase().includes(q) ||
            rec.entries.some(
              (e) =>
                e.text.toLowerCase().includes(q) ||
                e.speaker.toLowerCase().includes(q)
            )
        )
      : allRecords;

    savedCountEl.textContent = String(allRecords.length);

    if (filtered.length === 0) {
      savedListEl.innerHTML = `<div class="empty">${
        q ? 'No matching saved meetings.' : 'No saved meeting transcripts yet.'
      }</div>`;
      return;
    }

    savedListEl.innerHTML = filtered
      .map((rec) => {
        const when = rec.updatedAt ? new Date(rec.updatedAt).toLocaleString() : 'Unknown';
        const last = rec.entries[rec.entries.length - 1];
        const preview = last ? `${last.speaker}: ${last.text}` : 'Empty transcript';
        return `
          <div class="card" data-key="${escapeHtml(rec.key)}">
            <div class="card-top">
              <span class="code">${escapeHtml(rec.meetingCode)}</span>
              <span class="meta">${rec.entries.length} lines &bull; ${escapeHtml(when)}</span>
            </div>
            <div class="preview" title="${escapeHtml(preview)}">${escapeHtml(preview)}</div>
            <div class="card-actions">
              <button class="mini" data-action="copy" data-key="${escapeHtml(rec.key)}">Copy All</button>
              <button class="mini" data-action="txt" data-key="${escapeHtml(rec.key)}">.txt</button>
              <button class="mini" data-action="md" data-key="${escapeHtml(rec.key)}">.md</button>
              <button class="mini mini-del" data-action="delete" data-key="${escapeHtml(rec.key)}">Delete</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  async function loadSavedTranscripts() {
    const all = await chrome.storage.local.get(null);
    allRecords = Object.entries(all)
      .filter(
        ([key, val]) =>
          (key.startsWith('meetscribe_transcript_') || key.startsWith('meetrecite_transcript_')) &&
          val &&
          Array.isArray(val.entries)
      )
      .map(([key, val]) => ({ key, ...val }))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    renderList();
  }

  savedListEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const key = btn.dataset.key;
    const rec = allRecords.find((r) => r.key === key);
    if (!rec) return;

    if (action === 'copy') {
      await navigator.clipboard.writeText(formatTranscript(rec, 'txt'));
      btn.textContent = 'Copied!';
      setTimeout(() => (btn.textContent = 'Copy All'), 1200);
    } else if (action === 'txt' || action === 'md') {
      downloadRecord(rec, action);
    } else if (action === 'delete') {
      await chrome.storage.local.remove(key);
      loadSavedTranscripts();
    }
  });

  searchInputEl.addEventListener('input', renderList);

  loadSavedTranscripts();
})();
