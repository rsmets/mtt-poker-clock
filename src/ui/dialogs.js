/*
  Confirmation dialogs with optional "note" capture.

  Why we do this instead of just window.confirm/prompt:
  - We frequently need BOTH confirmation AND an optional note (audit history).
  - A single dialog provides a safer UX for "destructive" or irreversible actions.
  - Still dependency-free, still simple.
*/

/**
 * @typedef {{
 *  title: string;
 *  message: string;
 *  confirmText?: string;
 *  cancelText?: string;
 *  requireNote?: boolean;
 *  noteLabel?: string;
 *  notePlaceholder?: string;
 * }} ConfirmOpts
 */

/**
 * Shows a modal dialog and resolves when the user confirms or cancels.
 *
 * @param {ConfirmOpts} opts
 * @returns {Promise<{ok: boolean; note: string}>}
 */
export function confirmWithNote(opts) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.style.maxWidth = "720px";
    dialog.style.width = "calc(100% - 32px)";
    dialog.style.border = "1px solid rgba(255,255,255,0.12)";
    dialog.style.borderRadius = "14px";
    dialog.style.background = "#111826";
    dialog.style.color = "#e8eef9";
    dialog.style.padding = "18px";

    const requireNote = Boolean(opts.requireNote);

    dialog.innerHTML = `
      <div style="display:grid; gap:12px;">
        <div style="font-weight:800; font-size:18px;">${escapeHtml(opts.title)}</div>
        <div style="color:#9ab0cc; line-height:1.35;">${escapeHtml(opts.message)}</div>
        <div style="display:grid; gap:6px;">
          <div style="font-size:13px; color:#9ab0cc;">${escapeHtml(
            opts.noteLabel || "Note (optional)"
          )}${requireNote ? ' <span style="color:#f4d35e;">(required)</span>' : ""}</div>
          <textarea id="mtt_note" placeholder="${escapeHtml(
            opts.notePlaceholder || "Reason / context (shows in history log)"
          )}"></textarea>
        </div>
        <div style="display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap;">
          <button class="btn ghost" type="button" data-x="cancel">${escapeHtml(
            opts.cancelText || "Cancel"
          )}</button>
          <button class="btn primary" type="button" data-x="ok">${escapeHtml(
            opts.confirmText || "Confirm"
          )}</button>
        </div>
      </div>
    `;

    document.body.appendChild(dialog);

    /** @type {HTMLTextAreaElement|null} */
    const noteEl = dialog.querySelector("#mtt_note");
    if (noteEl) {
      // Auto-focus so the organizer can type immediately.
      noteEl.focus();
    }

    const finish = (ok) => {
      const note = String(noteEl?.value || "").trim();
      dialog.close();
      dialog.remove();
      resolve({ ok, note });
    };

    dialog.addEventListener("click", (e) => {
      const t = e.target;
      if (!(t instanceof HTMLElement)) return;
      const x = t.getAttribute("data-x");
      if (x === "cancel") finish(false);
      if (x === "ok") {
        const note = String(noteEl?.value || "").trim();
        if (requireNote && !note) {
          // Very lightweight validation: keep focus and do nothing.
          noteEl?.focus();
          return;
        }
        finish(true);
      }
    });

    dialog.addEventListener("cancel", (e) => {
      // Prevent ESC from closing without us resolving predictably.
      e.preventDefault();
      finish(false);
    });

    dialog.showModal();
  });
}

/**
 * Very small HTML escape helper to keep dialog safe.
 * @param {string} s
 * @returns {string}
 */
function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

