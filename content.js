(function () {
  "use strict";

  const EDITOR_SELECTOR = [
    "#prompt-textarea",
    "#mobile-composer-prompt",
    '[data-testid="prompt-textarea"]',
    '[data-mobile-composer-prompt]',
    '[contenteditable="true"][role="textbox"]'
  ].join(",");
  const SEND_SELECTOR = [
    '[data-testid="send-button"]',
    '[aria-label="Send prompt"]',
    '[aria-label="Send message"]',
    '[aria-label="傳送訊息"]',
    '[aria-label="傳送"]'
  ].join(",");

  let dialogHost;
  let dialogShadow;
  let badgeHost;
  let badgeText;
  let activeDialog = null;
  let badgeTimer;

  function isEditable(element) {
    return element instanceof HTMLTextAreaElement || element?.isContentEditable;
  }

  function editorFromTarget(target) {
    if (!(target instanceof Element)) return null;
    const editor = target.closest(EDITOR_SELECTOR);
    return editor && isEditable(editor) ? editor : null;
  }

  function findEditor() {
    return [...document.querySelectorAll(EDITOR_SELECTOR)]
      .find((element) => isEditable(element) && element.getClientRects().length > 0) || null;
  }

  function editorText(editor) {
    return editor instanceof HTMLTextAreaElement ? editor.value : editor.innerText || editor.textContent || "";
  }

  function stop(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function setTextareaValue(editor, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    if (!setter) return false;
    setter.call(editor, value);
    editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: value }));
    return editor.value === value;
  }

  function insertIntoContenteditable(editor, value, savedRange, replaceAll) {
    editor.focus();
    const selection = window.getSelection();
    if (!selection) return false;
    const range = replaceAll ? document.createRange() : savedRange;
    if (!range) return false;
    if (replaceAll) range.selectNodeContents(editor);
    selection.removeAllRanges();
    selection.addRange(range);
    const inserted = document.execCommand("insertText", false, value);
    return inserted && editorText(editor).includes(value);
  }

  function replaceWithMasked(context) {
    const { editor, mode, scan, selection } = context;
    if (!editor.isConnected || !scan.maskedText) return false;
    if (editor instanceof HTMLTextAreaElement) {
      if (mode === "send") return setTextareaValue(editor, scan.maskedText);
      const before = editor.value.slice(0, selection?.start ?? editor.selectionStart);
      const after = editor.value.slice(selection?.end ?? editor.selectionEnd);
      return setTextareaValue(editor, before + scan.maskedText + after);
    }
    return insertIntoContenteditable(editor, scan.maskedText, selection?.range, mode === "send");
  }

  async function copyMasked(value) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      return false;
    }
  }

  function ensureDialog() {
    if (dialogHost) return;
    dialogHost = document.createElement("div");
    dialogHost.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;display:none";
    dialogShadow = dialogHost.attachShadow({ mode: "open" });
    dialogShadow.innerHTML = `
      <style>
        *{box-sizing:border-box}
        .veil{position:fixed;inset:0;display:grid;place-items:center;padding:16px;background:#13292399;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#173037}
        .card{width:min(440px,100%);max-height:90vh;overflow:auto;padding:22px;border:1px solid #d5e1dd;border-radius:17px;background:#fff;box-shadow:0 24px 80px #10262244}
        .eyebrow{margin:0 0 8px;color:#a43e30;font-size:11px;font-weight:800;letter-spacing:.1em}
        h2{margin:0;font-size:20px;line-height:1.3}
        .detail{margin:9px 0 13px;color:#5d7377;font-size:13px;line-height:1.55}
        .types{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 15px;padding:0;list-style:none}
        .types li{padding:5px 8px;border-radius:7px;background:#fff0e6;color:#8d4f22;font-size:12px;font-weight:700}
        .preview-label{display:block;margin-bottom:7px;font-size:12px;font-weight:800}
        pre{max-height:150px;overflow:auto;margin:0;padding:11px;border:1px solid #d7e3df;border-radius:9px;background:#f6faf8;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 "Segoe UI",sans-serif}
        .actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:17px}
        button{padding:9px 12px;border:1px solid #b6c9c3;border-radius:8px;background:white;color:#244441;font:700 12px "Segoe UI",sans-serif;cursor:pointer}
        button:hover{background:#f0f7f4}
        button.primary{border-color:#17695c;background:#17695c;color:white}
        button.primary:hover{background:#0e574b}
        .status{min-height:17px;margin:10px 0 0;color:#45635e;font-size:11px}
        .note{margin:14px 0 0;color:#71837f;font-size:11px;line-height:1.45}
      </style>
      <div class="veil">
        <section class="card" role="dialog" aria-modal="true" aria-labelledby="dlp-title">
          <p class="eyebrow">送出前本機檢查</p>
          <h2 id="dlp-title"></h2>
          <p id="dlp-detail" class="detail"></p>
          <ul id="dlp-types" class="types"></ul>
          <div id="dlp-preview-wrap">
            <span class="preview-label">遮蔽後預覽</span>
            <pre id="dlp-preview"></pre>
          </div>
          <div class="actions">
            <button id="dlp-replace" class="primary" type="button">改用遮蔽文字</button>
            <button id="dlp-copy" type="button">複製遮蔽版</button>
            <button id="dlp-cancel" type="button">返回修改</button>
          </div>
          <p id="dlp-status" class="status" role="status"></p>
          <p class="note">不會自動送出。此示範只辨識固定格式，無法判定所有商業機密。</p>
        </section>
      </div>`;
    document.documentElement.append(dialogHost);

    dialogShadow.getElementById("dlp-cancel").addEventListener("click", hideDialog);
    dialogShadow.getElementById("dlp-replace").addEventListener("click", () => {
      if (!activeDialog) return;
      if (replaceWithMasked(activeDialog)) {
        hideDialog();
        showBadge("已換成遮蔽版，請確認後自行送出。", "ok");
      } else {
        dialogShadow.getElementById("dlp-status").textContent = "網站輸入框無法可靠替換；請改用複製遮蔽版。";
      }
    });
    dialogShadow.getElementById("dlp-copy").addEventListener("click", async () => {
      if (!activeDialog?.scan.maskedText) return;
      const copied = await copyMasked(activeDialog.scan.maskedText);
      dialogShadow.getElementById("dlp-status").textContent = copied
        ? "已複製遮蔽版。請返回修改，再自行貼上。"
        : "複製失敗；可手動選取上方預覽文字。";
    });
  }

  function hideDialog() {
    if (!dialogHost) return;
    const editor = activeDialog?.editor;
    dialogHost.style.display = "none";
    activeDialog = null;
    editor?.focus();
  }

  function runIntegration(context) {
    if (!context.scan.hits.length) return;
    const integration = globalThis.DlpIntegration;
    if (typeof integration?.onDetected !== "function") return;
    const detection = {
      trigger: context.mode,
      originalText: context.text,
      action: context.scan.action,
      hits: context.scan.hits.map(({ id, label, severity, start, end }) => ({ id, label, severity, start, end })),
      maskedText: context.scan.maskedText
    };
    Promise.resolve()
      .then(() => integration.onDetected(detection))
      .then((result) => {
        if (activeDialog !== context || typeof result?.message !== "string") return;
        const status = dialogShadow.getElementById("dlp-status");
        if (!status.textContent) status.textContent = result.message.slice(0, 160);
      })
      .catch(() => {
        if (activeDialog !== context) return;
        const status = dialogShadow.getElementById("dlp-status");
        if (!status.textContent) status.textContent = "自訂程式執行失敗；攔截仍生效。";
      });
  }

  function showDialog(context) {
    ensureDialog();
    activeDialog = context;
    const { scan, mode } = context;
    dialogShadow.getElementById("dlp-title").textContent = scan.action === "review"
      ? "文字過長，無法完整檢查"
      : scan.action === "block" ? "偵測到高風險內容" : "偵測到可能的個資";
    dialogShadow.getElementById("dlp-detail").textContent = scan.action === "review"
      ? scan.reason
      : mode === "paste"
        ? "本次貼上已停止；文字尚未進入輸入框。"
        : "本次送出已停止；文字仍留在輸入框中。";
    const types = dialogShadow.getElementById("dlp-types");
    types.replaceChildren();
    const counts = new Map();
    for (const hit of scan.hits) counts.set(hit.label, (counts.get(hit.label) || 0) + 1);
    for (const [label, count] of counts) {
      const item = document.createElement("li");
      item.textContent = `${label} ${count} 處`;
      types.append(item);
    }
    dialogShadow.getElementById("dlp-preview-wrap").hidden = scan.action === "review";
    dialogShadow.getElementById("dlp-replace").hidden = scan.action === "review";
    dialogShadow.getElementById("dlp-copy").hidden = scan.action === "review";
    dialogShadow.getElementById("dlp-preview").textContent = scan.maskedText;
    dialogShadow.getElementById("dlp-status").textContent = "";
    dialogHost.style.display = "block";
    dialogShadow.getElementById("dlp-cancel").focus();
    runIntegration(context);
  }

  function ensureBadge() {
    if (badgeHost) return;
    badgeHost = document.createElement("div");
    badgeHost.style.cssText = "all:initial;position:fixed;right:16px;bottom:84px;z-index:2147483646;pointer-events:none";
    const shadow = badgeHost.attachShadow({ mode: "open" });
    shadow.innerHTML = '<span id="badge" style="display:none;padding:7px 10px;border-radius:8px;background:#9b5425;color:white;box-shadow:0 6px 18px #0003;font:700 12px -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif"></span>';
    badgeText = shadow.getElementById("badge");
    document.documentElement.append(badgeHost);
  }

  function showBadge(message, kind) {
    ensureBadge();
    badgeText.textContent = message;
    badgeText.style.background = kind === "ok" ? "#17695c" : "#9b5425";
    badgeText.style.display = "inline-block";
    if (kind === "ok") {
      clearTimeout(badgeTimer);
      badgeTimer = setTimeout(() => { badgeText.style.display = "none"; }, 3600);
    }
  }

  function refreshBadge(editor) {
    if (activeDialog) return;
    const value = editorText(editor);
    if (!value.trim()) {
      if (badgeText) badgeText.style.display = "none";
      return;
    }
    const scan = DlpDetector.scanText(value);
    if (scan.action === "allow") {
      if (badgeText) badgeText.style.display = "none";
    } else if (scan.action === "review") {
      showBadge("文字過長，請分段檢查", "warn");
    } else {
      showBadge(`送出前提醒：${scan.hits.length} 處敏感格式`, "warn");
    }
  }

  function guardSend(event, editor) {
    if (!editor) return;
    if (activeDialog) {
      stop(event);
      return;
    }
    const value = editorText(editor);
    if (!value.trim()) return;
    const scan = DlpDetector.scanText(value);
    if (scan.action === "allow") return;
    stop(event);
    showDialog({ mode: "send", editor, scan, text: value });
  }

  document.addEventListener("paste", (event) => {
    const editor = editorFromTarget(event.target);
    if (!editor) return;
    if (activeDialog) {
      stop(event);
      return;
    }
    const pasted = event.clipboardData?.getData("text/plain");
    if (!pasted) return;
    const scan = DlpDetector.scanText(pasted);
    if (scan.action === "allow") return;
    const selection = editor instanceof HTMLTextAreaElement
      ? { start: editor.selectionStart, end: editor.selectionEnd }
      : { range: window.getSelection()?.rangeCount ? window.getSelection().getRangeAt(0).cloneRange() : null };
    stop(event);
    showDialog({ mode: "paste", editor, scan, selection, text: pasted });
  }, true);

  document.addEventListener("keydown", (event) => {
    if (activeDialog && event.key === "Escape") {
      event.preventDefault();
      hideDialog();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.altKey || event.isComposing) return;
    guardSend(event, editorFromTarget(event.target));
  }, true);

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("button");
    if (!button) return;
    const editor = findEditor();
    if (!editor) return;
    const sameForm = button.type === "submit" && button.closest("form")?.contains(editor);
    if (button.matches(SEND_SELECTOR) || sameForm) guardSend(event, editor);
  }, true);

  document.addEventListener("submit", (event) => {
    const editor = findEditor();
    if (editor && event.target.contains(editor)) guardSend(event, editor);
  }, true);

  document.addEventListener("input", (event) => {
    const editor = editorFromTarget(event.target);
    if (!editor) return;
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => refreshBadge(editor), 140);
  }, true);
})();
