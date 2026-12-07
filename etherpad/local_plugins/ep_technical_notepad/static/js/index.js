'use strict';

let padEditor = null;
let isPreviewOpen = false;
let previewDebounceTimer = null;
let isFullWidth = false;
let currentPadLangMode = 'blocks';
let editorHighlightTimer = null;
let lastEditorThemeDark = null;

function getPadLangStorageKey() {
  return 'ep_tn_pad_lang:' + (window.location.pathname || 'default');
}

function getAceInnerContext() {
  const $outer = $('iframe[name="ace_outer"]');
  if (!$outer.length) return null;
  const outerWin = $outer[0].contentWindow;
  const outerDoc = $outer[0].contentDocument || (outerWin && outerWin.document);
  if (!outerDoc) return null;
  const innerIframe = outerDoc.querySelector('iframe[name="ace_inner"]');
  if (!innerIframe) return null;
  const innerWin = innerIframe.contentWindow;
  const innerDoc = innerIframe.contentDocument || (innerWin && innerWin.document);
  if (!innerWin || !innerDoc) return null;
  return { outerWin, outerDoc, innerWin, innerDoc };
}

function isEditorDarkTheme(innerDoc) {
  try {
    const check = (el) => el && (
      el.classList.contains('dark-editor') ||
      el.classList.contains('super-dark-editor')
    );
    if (
      check(innerDoc.documentElement) ||
      check(innerDoc.body) ||
      check(document.documentElement) ||
      check(document.body)
    ) {
      return true;
    }
    const bg = innerDoc.defaultView && innerDoc.body
      ? innerDoc.defaultView.getComputedStyle(innerDoc.body).backgroundColor
      : '';
    const rgbMatch = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (rgbMatch) {
      const lum = 0.299 * Number(rgbMatch[1]) + 0.587 * Number(rgbMatch[2]) + 0.114 * Number(rgbMatch[3]);
      return lum < 110;
    }
  } catch (e) {}
  return false;
}

/**
 * Injects CSS Custom Highlight API rules (::highlight(hljs-*)) into ace_inner
 * with adaptive Light / Dark palettes. Zero DOM mutation on editable content.
 */
function ensureEditorHighlightStyle(innerDoc) {
  const dark = isEditorDarkTheme(innerDoc);
  let styleEl = innerDoc.getElementById('ep_tn_hljs_editor_style');
  if (styleEl && lastEditorThemeDark === dark) {
    return;
  }
  if (!styleEl) {
    styleEl = innerDoc.createElement('style');
    styleEl.id = 'ep_tn_hljs_editor_style';
    (innerDoc.head || innerDoc.body).appendChild(styleEl);
  }
  lastEditorThemeDark = dark;

  if (dark) {
    styleEl.textContent = `
      ::highlight(hljs-comment)  { color: #64748b; }
      ::highlight(hljs-keyword)  { color: #c084fc; }
      ::highlight(hljs-string)   { color: #4ade80; }
      ::highlight(hljs-number)   { color: #fb923c; }
      ::highlight(hljs-tag)      { color: #94a3b8; }
      ::highlight(hljs-name)     { color: #38bdf8; }
      ::highlight(hljs-attr)     { color: #facc15; }
      ::highlight(hljs-built_in) { color: #2dd4bf; }
      ::highlight(hljs-title)    { color: #60a5fa; }
      ::highlight(hljs-variable) { color: #f472b6; }
      ::highlight(hljs-meta)     { color: #67e8f9; }
      ::highlight(hljs-operator) { color: #94a3b8; }
      ::highlight(hljs-addition) { color: #4ade80; background-color: rgba(34, 197, 94, 0.16); }
      ::highlight(hljs-deletion) { color: #f87171; background-color: rgba(239, 68, 68, 0.16); }
      ::highlight(hljs-fence)    { color: #38bdf8; background-color: rgba(56, 189, 248, 0.12); }
    `;
  } else {
    styleEl.textContent = `
      ::highlight(hljs-comment)  { color: #64748b; }
      ::highlight(hljs-keyword)  { color: #7c3aed; }
      ::highlight(hljs-string)   { color: #15803d; }
      ::highlight(hljs-number)   { color: #c2410c; }
      ::highlight(hljs-tag)      { color: #475569; }
      ::highlight(hljs-name)     { color: #0369a1; }
      ::highlight(hljs-attr)     { color: #b45309; }
      ::highlight(hljs-built_in) { color: #0f766e; }
      ::highlight(hljs-title)    { color: #4f46e5; }
      ::highlight(hljs-variable) { color: #be123c; }
      ::highlight(hljs-meta)     { color: #0284c7; }
      ::highlight(hljs-operator) { color: #475569; }
      ::highlight(hljs-addition) { color: #15803d; background-color: rgba(34, 197, 94, 0.14); }
      ::highlight(hljs-deletion) { color: #b91c1c; background-color: rgba(239, 68, 68, 0.14); }
      ::highlight(hljs-fence)    { color: #0284c7; background-color: rgba(14, 165, 233, 0.10); }
    `;
  }
}

function collectLineTextNodes(innerDoc, lineEl) {
  const nodes = [];
  let text = '';
  const walker = innerDoc.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode()) !== null) {
    const val = node.nodeValue || '';
    if (val.length > 0) {
      nodes.push({ node, start: text.length, end: text.length + val.length });
      text += val;
    }
  }
  return { text, nodes };
}

function createRangeForToken(innerDoc, nodes, start, end) {
  let startNode = null;
  let startOffset = 0;
  let endNode = null;
  let endOffset = 0;

  for (let i = 0; i < nodes.length; i++) {
    const item = nodes[i];
    if (!startNode && start >= item.start && start < item.end) {
      startNode = item.node;
      startOffset = start - item.start;
    }
    if (startNode && end > item.start && end <= item.end) {
      endNode = item.node;
      endOffset = end - item.start;
      break;
    }
  }

  if (!startNode || !endNode) return null;
  try {
    const range = innerDoc.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    return range;
  } catch (e) {
    return null;
  }
}

/**
 * Applies highlight.js syntax highlighting inside Etherpad's live Ace editor
 * using CSS Custom Highlight API (CSS.highlights) without mutating DOM or changesets.
 */
function applyEditorSyntaxHighlight() {
  try {
    const H = window.epTechnicalNotepadHighlighter;
    if (!H) return;

    const ctx = getAceInnerContext();
    if (!ctx) return;

    const { innerWin, innerDoc } = ctx;
    const innerBody = innerDoc.getElementById('innerdocbody');
    if (!innerBody) return;

    const supportsCustomHighlight =
      Boolean(innerWin.CSS && innerWin.CSS.highlights && typeof innerWin.Highlight === 'function');

    ensureEditorHighlightStyle(innerDoc);

    if (currentPadLangMode === 'off') {
      innerBody.classList.remove('ep-tn-code-mode');
      if (supportsCustomHighlight) {
        for (const group of H.TOKEN_GROUPS) {
          innerWin.CSS.highlights.delete(group);
        }
      }
      updateToolbarLangTitle(null);
      return;
    }

    const lineEls = Array.from(innerBody.children);
    const lineInfos = lineEls.map((el) => collectLineTextNodes(innerDoc, el));
    const lines = lineInfos.map((info) => info.text);

    const plan = H.computeEditorHighlightPlan(lines, currentPadLangMode);
    innerBody.classList.toggle('ep-tn-code-mode', Boolean(plan.isCodeMode));
    updateToolbarLangTitle(plan.detectedPadLang);

    if (!supportsCustomHighlight) return;

    const rangesByGroup = new Map();
    for (const [lineIdx, tokens] of plan.lineTokensByLine.entries()) {
      const info = lineInfos[lineIdx];
      if (!info || !info.nodes.length) continue;

      for (let t = 0; t < tokens.length; t++) {
        const tok = tokens[t];
        const range = createRangeForToken(innerDoc, info.nodes, tok.start, tok.end);
        if (range) {
          let list = rangesByGroup.get(tok.group);
          if (!list) {
            list = [];
            rangesByGroup.set(tok.group, list);
          }
          list.push(range);
        }
      }
    }

    for (const group of H.TOKEN_GROUPS) {
      const ranges = rangesByGroup.get(group);
      if (ranges && ranges.length > 0) {
        innerWin.CSS.highlights.set(group, new innerWin.Highlight(...ranges));
      } else {
        innerWin.CSS.highlights.delete(group);
      }
    }
  } catch (err) {
    console.debug('[Technical Notepad] Editor syntax highlight notice:', err);
  }
}

function queueEditorHighlight(delayMs = 90) {
  clearTimeout(editorHighlightTimer);
  editorHighlightTimer = setTimeout(applyEditorSyntaxHighlight, delayMs);
}

function updateToolbarLangTitle(detectedLang) {
  const $sel = $('#ep_tn_lang_select');
  if (!$sel.length) return;
  if (currentPadLangMode === 'auto' && detectedLang && detectedLang !== 'plaintext') {
    $sel.attr('title', `Renklendirme Modu: Pad Otomatik (Algılanan: ${detectedLang.toUpperCase()})`);
  } else {
    $sel.attr('title', 'Renklendirme Modu / Pad Dili (highlight.js)');
  }
}

function setPadLanguageMode(mode, notify = true) {
  const H = window.epTechnicalNotepadHighlighter;
  const normalized = H ? H.normalizeLanguage(mode) : (mode || 'blocks');
  currentPadLangMode = normalized || 'blocks';

  const $sel = $('#ep_tn_lang_select');
  if ($sel.length && $sel.val() !== currentPadLangMode) {
    $sel.val(currentPadLangMode);
  }

  try {
    localStorage.setItem(getPadLangStorageKey(), currentPadLangMode);
  } catch (e) {}

  applyEditorSyntaxHighlight();

  if (isPreviewOpen) {
    lastRenderedText = null;
    renderLivePreview();
  }

  if (notify) {
    const labelMap = {
      blocks: 'Blok Modu (Otomatik)',
      auto: 'Pad Otomatik Algılama',
      off: 'Kapalı'
    };
    const label = labelMap[currentPadLangMode] || currentPadLangMode.toUpperCase();
    showToast(`Syntax renklendirme: ${label}`, 'info', 2200);
  }
}

exports.aceEditorCSS = () => [
  'ep_technical_notepad/static/css/editor.css'
];

/**
 * Injects modern, high-contrast scrollbar and ensures smooth mouse wheel scrolling in the left panel (ace_outer)
 */
function applyLeftPanelScrollbar() {
  try {
    const $outerIframe = $('iframe[name="ace_outer"]');
    if (!$outerIframe.length) return;
    const outerWin = $outerIframe[0].contentWindow;
    const outerDoc = $outerIframe[0].contentDocument || (outerWin && outerWin.document);
    if (!outerDoc) return;

    let styleEl = outerDoc.getElementById('ep_tn_left_panel_scrollbar_style');
    if (!styleEl) {
      styleEl = outerDoc.createElement('style');
      styleEl.id = 'ep_tn_left_panel_scrollbar_style';
      (outerDoc.head || outerDoc.body).appendChild(styleEl);
    }

    styleEl.textContent = `
      html {
        overflow-y: scroll !important;
        overflow-x: hidden !important;
        height: 100% !important;
        scrollbar-gutter: stable !important;
      }

      body, #outerdocbody {
        overflow-y: visible !important;
        overflow-x: hidden !important;
        min-height: 100% !important;
        height: auto !important;
      }

      /* Sol Panel Kaydırma Çubuğu (En sağ kenarda, yüksek kontrastlı ve estetik) */
      ::-webkit-scrollbar {
        width: 10px !important;
        height: 10px !important;
      }
      ::-webkit-scrollbar-track {
        background: #f1f5f9 !important;
        border-left: 1px solid #cbd5e1 !important;
      }
      ::-webkit-scrollbar-thumb {
        background: #94a3b8 !important;
        border-radius: 5px !important;
        border: 2px solid #f1f5f9 !important;
        min-height: 40px !important;
      }
      ::-webkit-scrollbar-thumb:hover {
        background: #64748b !important;
      }
      ::-webkit-scrollbar-thumb:active {
        background: #0284c7 !important;
      }

      * {
        scrollbar-width: thin !important;
        scrollbar-color: #94a3b8 #f1f5f9 !important;
      }
    `;

    // Forward wheel events from inner editor iframe and outer doc
    const bindWheel = (doc) => {
      if (!doc || doc._ep_tn_wheel_bound) return;
      doc._ep_tn_wheel_bound = true;

      doc.addEventListener('wheel', (e) => {
        // Do not intercept ctrl+wheel (zoom)
        if (e.ctrlKey) return;
        const scrollEl = outerDoc.scrollingElement || outerDoc.documentElement;
        if (!scrollEl) return;

        const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
        if (maxScroll <= 0) return;

        const prevScroll = scrollEl.scrollTop;
        scrollEl.scrollTop += e.deltaY;

        // If the scroll moved or attempted to move within bounds, prevent default so outer window doesn't jerk
        if (scrollEl.scrollTop !== prevScroll) {
          e.preventDefault();
        }
      }, { passive: false });
    };

    bindWheel(outerDoc);

    const bindInnerWheel = () => {
      const innerIframe = outerDoc.querySelector('iframe[name="ace_inner"]');
      if (!innerIframe) return;
      const innerDoc = innerIframe.contentDocument || (innerIframe.contentWindow && innerIframe.contentWindow.document);
      if (innerDoc) {
        bindWheel(innerDoc);
      }
    };

    bindInnerWheel();
    setTimeout(bindInnerWheel, 300);
    setTimeout(bindInnerWheel, 1000);
  } catch (err) {
    console.debug('[Technical Notepad] Left panel scrollbar notice:', err);
  }
}

const authorColorMap = new Map();

function getAuthorClassName(author) {
  if (!author) return '';
  return `author-${author.replace(/[^a-y0-9]/g, (c) => (c === '.' ? '-' : `z${c.charCodeAt(0)}z`))}`;
}

function resolveColor(c) {
  if (c == null) return null;
  if (typeof c === 'number' && window.clientVars && window.clientVars.colorPalette) {
    return window.clientVars.colorPalette[c] || null;
  }
  return typeof c === 'string' ? c : null;
}

/**
 * Injects clean pipe "|" line style into the inner editor iframe (ace_inner),
 * removing all solid text background highlighting and setting a neutral fallback border.
 */
function applyInnerPipeStyle() {
  try {
    const $outer = $('iframe[name="ace_outer"]');
    if (!$outer.length) return;
    const outerDoc = $outer[0].contentDocument || $outer.contents()[0];
    if (!outerDoc) return;
    const innerIframe = outerDoc.querySelector('iframe[name="ace_inner"]');
    if (!innerIframe) return;
    const innerDoc = innerIframe.contentDocument || (innerIframe.contentWindow && innerIframe.contentWindow.document);
    if (!innerDoc) return;

    let styleEl = innerDoc.getElementById('ep_tn_pipe_style');
    if (!styleEl) {
      styleEl = innerDoc.createElement('style');
      styleEl.id = 'ep_tn_pipe_style';
      (innerDoc.head || innerDoc.body).appendChild(styleEl);
    }

    styleEl.textContent = `
      /* Strip all full text background highlight */
      #innerdocbody.authorColors span,
      #innerdocbody span,
      [class*="author-"] {
        background-color: transparent !important;
        text-decoration: none !important;
      }

      /* Clean Pipe "|" line indicator on the far left of each line (default neutral) */
      #innerdocbody > div {
        border-left: 3px solid #cbd5e1;
        padding-left: 10px !important;
        margin-left: 2px !important;
        min-height: 1.4em !important;
        transition: border-left-color 0.15s ease;
      }

      #innerdocbody > div:empty {
        border-left-color: #e2e8f0;
      }
    `;

    syncAuthorPipeStyles();
  } catch (err) {
    console.debug('[Technical Notepad] Pipe style notice:', err);
  }
}

/**
 * Dynamically synchronizes author pipe line colors with authors present in the pad.
 * Each author's written lines will have their left pipe indicator colored with their distinct author color.
 */
function syncAuthorPipeStyles() {
  try {
    const $outer = $('iframe[name="ace_outer"]');
    if (!$outer.length) return;
    const outerDoc = $outer[0].contentDocument || $outer.contents()[0];
    if (!outerDoc) return;
    const innerIframe = outerDoc.querySelector('iframe[name="ace_inner"]');
    if (!innerIframe) return;
    const innerDoc = innerIframe.contentDocument || (innerIframe.contentWindow && innerIframe.contentWindow.document);
    if (!innerDoc) return;

    // Scan clientVars and collabClient for historical and connected authors
    if (window.clientVars) {
      const hadata = window.clientVars.collab_client_vars && window.clientVars.collab_client_vars.historicalAuthorData;
      if (hadata) {
        for (const [authorId, data] of Object.entries(hadata)) {
          if (data && data.colorId != null) {
            const aClass = getAuthorClassName(authorId);
            const color = resolveColor(data.colorId);
            if (color && !authorColorMap.has(aClass)) {
              authorColorMap.set(aClass, color);
            }
          }
        }
      }

      if (window.pad && window.pad.myUserInfo && window.pad.myUserInfo.userId) {
        const myUserId = window.pad.myUserInfo.userId;
        const myColor = resolveColor(window.pad.myUserInfo.colorId);
        if (myColor) {
          authorColorMap.set(getAuthorClassName(myUserId), myColor);
        }
      }
    }

    if (window.pad && window.pad.collabClient && window.pad.collabClient.getConnectedUsers) {
      const connected = window.pad.collabClient.getConnectedUsers();
      for (const u of connected) {
        if (u && u.userId && u.colorId != null) {
          const aClass = getAuthorClassName(u.userId);
          const color = resolveColor(u.colorId);
          if (color) {
            authorColorMap.set(aClass, color);
          }
        }
      }
    }

    let styleEl = innerDoc.getElementById('ep_tn_author_pipes');
    if (!styleEl) {
      styleEl = innerDoc.createElement('style');
      styleEl.id = 'ep_tn_author_pipes';
      (innerDoc.head || innerDoc.body).appendChild(styleEl);
    }

    let css = `
      /* Strip all full text background highlight */
      #innerdocbody.authorColors span,
      #innerdocbody span,
      [class*="author-"] {
        background-color: transparent !important;
        text-decoration: none !important;
      }
    `;

    for (const [aClass, color] of authorColorMap.entries()) {
      css += `
        #innerdocbody.authorColors > div:has(.${aClass}) {
          border-left-color: ${color} !important;
        }
      `;
    }

    styleEl.textContent = css;
  } catch (err) {
    console.debug('[Technical Notepad] syncAuthorPipeStyles notice:', err);
  }
}

exports.aceSetAuthorStyle = (hookName, context) => {
  let authorClass = '';
  if (context.authorSelector) {
    const match = context.authorSelector.match(/\.(author-[a-zA-Z0-9_-]+)/);
    if (match) authorClass = match[1];
  }
  if (!authorClass && context.author) {
    authorClass = getAuthorClassName(context.author);
  }

  // Strip text background highlighting from inner and parent
  if (context.authorSelector) {
    if (context.dynamicCSS) {
      const s = context.dynamicCSS.selectorStyle(context.authorSelector);
      s.backgroundColor = 'transparent';
      s.textDecoration = 'none';
    }
    if (context.parentDynamicCSS) {
      const ps = context.parentDynamicCSS.selectorStyle(context.authorSelector);
      ps.backgroundColor = 'transparent';
      ps.textDecoration = 'none';
    }
  }

  if (!context.info) {
    if (authorClass) authorColorMap.delete(authorClass);
    if (context.dynamicCSS && authorClass) {
      context.dynamicCSS.removeSelectorStyle(`#innerdocbody.authorColors > div:has(.${authorClass})`);
    }
    syncAuthorPipeStyles();
    return true; // prevent default text background highlight
  }

  const bgcolor = resolveColor(context.info.bgcolor);
  if (bgcolor && authorClass) {
    authorColorMap.set(authorClass, bgcolor);

    // Apply rule in Etherpad's dynamicCSS
    if (context.dynamicCSS) {
      const lineSelector = `#innerdocbody.authorColors > div:has(.${authorClass})`;
      const style = context.dynamicCSS.selectorStyle(lineSelector);
      style.setProperty('border-left-color', bgcolor, 'important');
    }
  }

  syncAuthorPipeStyles();
  return true; // prevent default text background highlight
};

exports.postAceInit = (hookName, context) => {
  padEditor = context.ace;
  console.log('[Technical Notepad] Plugin successfully initialized with Ace editor.');

  // Initialize Mermaid with dark theme
  if (typeof window.mermaid !== 'undefined') {
    try {
      window.mermaid.initialize({
        startOnLoad: false,
        theme: 'dark',
        securityLevel: 'loose',
        themeVariables: {
          darkMode: true,
          background: '#101012',
          primaryColor: '#0284c7',
          primaryTextColor: '#f8fafc',
          primaryBorderColor: '#38bdf8',
          lineColor: '#38bdf8',
          secondaryColor: '#27272a',
          tertiaryColor: '#18181b'
        }
      });
    } catch (e) {
      console.warn('[Technical Notepad] Mermaid init notice:', e);
    }
  }

  // Track caret inside inner editor iframe
  const bindCaretTracker = () => {
    try {
      const $outer = $('iframe[name="ace_outer"]');
      if (!$outer.length) return;
      const outerDoc = $outer[0].contentDocument || $outer.contents()[0];
      if (!outerDoc) return;
      const innerIframe = outerDoc.querySelector('iframe[name="ace_inner"]');
      if (!innerIframe) return;
      const innerDoc = innerIframe.contentDocument || (innerIframe.contentWindow && innerIframe.contentWindow.document);
      if (!innerDoc || innerDoc._ep_tn_caret_bound) return;
      innerDoc._ep_tn_caret_bound = true;

      const onCaretEvent = () => updateLastCaret();
      innerDoc.addEventListener('keyup', onCaretEvent, { passive: true });
      innerDoc.addEventListener('mouseup', onCaretEvent, { passive: true });
      innerDoc.addEventListener('click', onCaretEvent, { passive: true });
    } catch (e) {
      console.debug('[Technical Notepad] Caret tracker notice:', e);
    }
  };

  bindCaretTracker();
  setTimeout(bindCaretTracker, 300);
  setTimeout(bindCaretTracker, 1000);

  // Restore saved syntax language mode for this pad
  try {
    const savedLang = localStorage.getItem(getPadLangStorageKey());
    if (savedLang) {
      currentPadLangMode = savedLang;
      const $sel = $('#ep_tn_lang_select');
      if ($sel.length) $sel.val(currentPadLangMode);
    }
  } catch (e) {}

  // Ensure left panel has a visible scrollbar, pipe line styling, and in-editor syntax highlighting
  applyLeftPanelScrollbar();
  applyInnerPipeStyle();
  applyEditorSyntaxHighlight();
  setTimeout(() => { applyLeftPanelScrollbar(); applyInnerPipeStyle(); applyEditorSyntaxHighlight(); }, 300);
  setTimeout(() => { applyLeftPanelScrollbar(); applyInnerPipeStyle(); applyEditorSyntaxHighlight(); }, 1000);
  setTimeout(() => { applyLeftPanelScrollbar(); applyInnerPipeStyle(); applyEditorSyntaxHighlight(); }, 2500);

  // Prevent main window scroll shifting so screen never slides
  window.addEventListener('scroll', () => {
    if (window.scrollY !== 0 || window.scrollX !== 0) {
      window.scrollTo(0, 0);
    }
  }, { passive: false });
};

let lastCaretPos = null;

/**
 * Tracks and saves the user's current caret or selection position.
 */
function updateLastCaret(rep) {
  if (rep && rep.selStart) {
    lastCaretPos = [rep.selStart[0], rep.selStart[1]];
    return;
  }
  if (!padEditor) return;
  try {
    padEditor.callWithAce((ace) => {
      const r = ace.ace_getRep();
      if (r && r.selStart) {
        lastCaretPos = [r.selStart[0], r.selStart[1]];
      }
    }, 'trackCaret', true);
  } catch (e) {}
}

/**
 * Retrieves the current selection or caret position with fallback to last known caret.
 */
function getCursorOrSelection(ace) {
  const rep = ace.ace_getRep();
  const hasSelection = rep.selStart && rep.selEnd &&
    (rep.selStart[0] !== rep.selEnd[0] || rep.selStart[1] !== rep.selEnd[1]);

  if (hasSelection) {
    const isForward = rep.selStart[0] < rep.selEnd[0] ||
      (rep.selStart[0] === rep.selEnd[0] && rep.selStart[1] <= rep.selEnd[1]);
    const start = isForward ? rep.selStart : rep.selEnd;
    const end = isForward ? rep.selEnd : rep.selStart;

    const lines = [];
    for (let i = start[0]; i <= end[0]; i++) {
      const lineText = (rep.lines.atIndex(i) && rep.lines.atIndex(i).text) || '';
      if (start[0] === end[0]) {
        lines.push(lineText.substring(start[1], end[1]));
      } else if (i === start[0]) {
        lines.push(lineText.substring(start[1]));
      } else if (i === end[0]) {
        lines.push(lineText.substring(0, end[1]));
      } else {
        lines.push(lineText);
      }
    }

    lastCaretPos = [start[0], start[1]];
    return {
      hasSelection: true,
      text: lines.join('\n'),
      start: [start[0], start[1]],
      end: [end[0], end[1]]
    };
  }

  // Caret position (cursor without selection)
  let caret = null;
  if (rep && rep.selStart) {
    caret = [rep.selStart[0], rep.selStart[1]];
    lastCaretPos = [caret[0], caret[1]];
  } else if (lastCaretPos) {
    caret = [lastCaretPos[0], lastCaretPos[1]];
  } else {
    const lineCount = rep.lines.length();
    if (lineCount > 0) {
      const lastLineText = (rep.lines.atIndex(lineCount - 1) && rep.lines.atIndex(lineCount - 1).text) || '';
      caret = [lineCount - 1, lastLineText.length];
    } else {
      caret = [0, 0];
    }
    lastCaretPos = [caret[0], caret[1]];
  }

  return {
    hasSelection: false,
    text: '',
    start: [caret[0], caret[1]],
    end: [caret[0], caret[1]]
  };
}

/**
 * Modern floating toast notifications
 */
function showToast(message, type = 'info', duration = 3500) {
  $('.ep-tn-toast').remove();
  const $toast = $(`<div class="ep-tn-toast ep-tn-toast-${type}">${message}</div>`);
  $('body').append($toast);
  const time = type === 'error' ? 6000 : duration;
  setTimeout(() => {
    $toast.fadeOut(400, () => $toast.remove());
  }, time);
}

/**
 * Extracts selection range and text, or falls back to full pad text
 */
function getSelectedOrFullText(ace) {
  const rep = ace.ace_getRep();
  const hasSelection = rep.selStart && rep.selEnd &&
    (rep.selStart[0] !== rep.selEnd[0] || rep.selStart[1] !== rep.selEnd[1]);

  if (hasSelection) {
    const lines = [];
    const startLine = Math.min(rep.selStart[0], rep.selEnd[0]);
    const endLine = Math.max(rep.selStart[0], rep.selEnd[0]);
    const isForward = rep.selStart[0] < rep.selEnd[0] ||
      (rep.selStart[0] === rep.selEnd[0] && rep.selStart[1] <= rep.selEnd[1]);
    const startCol = isForward ? rep.selStart[1] : rep.selEnd[1];
    const endCol = isForward ? rep.selEnd[1] : rep.selStart[1];

    for (let i = startLine; i <= endLine; i++) {
      const lineText = rep.lines.atIndex(i).text || '';
      if (startLine === endLine) {
        lines.push(lineText.substring(startCol, endCol));
      } else if (i === startLine) {
        lines.push(lineText.substring(startCol));
      } else if (i === endLine) {
        lines.push(lineText.substring(0, endCol));
      } else {
        lines.push(lineText);
      }
    }

    return {
      text: lines.join('\n'),
      hasSelection: true,
      start: isForward ? rep.selStart : rep.selEnd,
      end: isForward ? rep.selEnd : rep.selStart
    };
  }

  // Fallback: Full pad document
  const fullText = ace.ace_exportText() || '';
  const lineCount = rep.lines.length();
  const lastLineText = lineCount > 0 ? rep.lines.atIndex(lineCount - 1).text : '';
  return {
    text: fullText,
    hasSelection: false,
    start: [0, 0],
    end: [Math.max(0, lineCount - 1), (lastLineText || '').length]
  };
}

/**
 * Replaces selected range or entire document with new text
 */
function replaceText(ace, selInfo, newText) {
  ace.ace_replaceRange(selInfo.start, selInfo.end, newText);
}

/**
 * Multi-Block Stream Parser
 * Renders plain text as raw Notepad lines, and selectively formats & highlights
 * ```markdown, ```xml, ```json, ```http, ```js, ```mermaid, unlabeled auto-detect blocks,
 * and pad-level single-language mode via highlight.js.
 */
function parseMultiBlockNotepad(rawText) {
  const F = window.epTechnicalNotepadFormatters || {};
  const H = window.epTechnicalNotepadHighlighter || null;
  const escape = F.escapeHtml || (H && H.escapeHtml) || ((s) => s);

  if (!rawText || !rawText.trim()) {
    return '<div class="ep-tn-preview-placeholder"><p>Notepad önizleme alanı boş. Sol tarafta notlarınızı veya ``` bloklarınızı yazın.</p></div>';
  }

  const lines = rawText.split('\n');

  // Pad-level highlighting mode when pad contains no fenced ``` blocks
  const hasFences = lines.some((l) => (l || '').trim().startsWith('```'));
  if (!hasFences && currentPadLangMode !== 'blocks' && currentPadLangMode !== 'off') {
    return renderBlock(currentPadLangMode, rawText, escape, F, '', {
      isWholePad: true,
      startLine: -1
    });
  }

  let html = '';
  let inBlock = false;
  let blockLang = '';
  let blockTitle = '';
  let blockStartLine = -1;
  let blockLines = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!inBlock) {
      if (trimmed.startsWith('```')) {
        inBlock = true;
        blockStartLine = i;
        const headerRaw = trimmed.substring(3).trim();
        const colonIdx = headerRaw.indexOf(':');
        if (colonIdx !== -1) {
          blockLang = headerRaw.substring(0, colonIdx).trim().toLowerCase();
          blockTitle = headerRaw.substring(colonIdx + 1).trim();
        } else {
          const spaceIdx = headerRaw.indexOf(' ');
          if (spaceIdx !== -1) {
            blockLang = headerRaw.substring(0, spaceIdx).trim().toLowerCase();
            blockTitle = headerRaw.substring(spaceIdx + 1).trim();
          } else {
            blockLang = headerRaw.toLowerCase();
            blockTitle = '';
          }
        }
        blockLines = [];
      } else {
        // Formatsız düz Notepad satırı
        html += `<div class="tn-plain-line">${escape(line) || '&nbsp;'}</div>`;
      }
    } else {
      if (trimmed === '```') {
        // Bloğu kapat ve kendi formatında render et
        inBlock = false;
        const blockContent = blockLines.join('\n');
        html += renderBlock(blockLang, blockContent, escape, F, blockTitle, {
          isWholePad: false,
          startLine: blockStartLine
        });
        blockLang = '';
        blockTitle = '';
        blockStartLine = -1;
        blockLines = [];
      } else {
        blockLines.push(line);
      }
    }
  }

  // Açık kalmış blok varsa kapat
  if (inBlock) {
    const blockContent = blockLines.join('\n');
    html += renderBlock(blockLang, blockContent, escape, F, blockTitle, {
      isWholePad: false,
      startLine: blockStartLine
    });
  }

  return html;
}

let blockCounter = 0;
window.epTnBlockData = {};

function buildBlockLangOptions(selectedLang) {
  const H = window.epTechnicalNotepadHighlighter;
  const langs = (H && H.SUPPORTED_LANGUAGES) || [
    { id: 'xml', label: 'XML / HTML' },
    { id: 'json', label: 'JSON' },
    { id: 'http', label: 'HTTP' },
    { id: 'javascript', label: 'JavaScript' },
    { id: 'plaintext', label: 'Plain Text' }
  ];

  let opts = `<option value="auto"${selectedLang === 'auto' ? ' selected' : ''}>auto</option>`;
  let found = selectedLang === 'auto';
  for (let i = 0; i < langs.length; i++) {
    const l = langs[i];
    const isSel = l.id === selectedLang;
    if (isSel) found = true;
    opts += `<option value="${l.id}"${isSel ? ' selected' : ''}>${l.id}</option>`;
  }
  if (!found && selectedLang) {
    opts += `<option value="${selectedLang}" selected>${selectedLang}</option>`;
  }
  return opts;
}

/**
 * Creates modern block header with interactive language selector on the left,
 * optional auto-detected badge & title badge, and @ mention + Kopyala buttons on the right.
 */
function createBlockHeader(lang, rawCode, title = '', meta = {}) {
  const blockId = 'tn_block_' + (++blockCounter);
  window.epTnBlockData[blockId] = rawCode;
  const safeLang = (lang || 'plaintext').toLowerCase();
  const safeTitle = (title || '').trim();
  const autoDetected = Boolean(meta.autoDetected);
  const isWholePad = Boolean(meta.isWholePad);
  const startLine = typeof meta.startLine === 'number' ? meta.startLine : -1;
  const allowLangSelect = meta.allowLangSelect !== false;

  const escapedTitle = safeTitle
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const langControlHtml = allowLangSelect
    ? `<select class="tn-block-lang-select" data-start-line="${startLine}" data-whole-pad="${isWholePad ? '1' : '0'}" data-title="${escapedTitle}" title="Blok dilini değiştir (highlight.js)">${buildBlockLangOptions(autoDetected ? safeLang : safeLang)}</select>${autoDetected ? '<span class="tn-block-auto-badge" title="Otomatik algılandı">auto</span>' : ''}`
    : `<span class="tn-block-lang-label">${safeLang}</span>`;

  return `<div class="tn-block-header"><div class="tn-block-header-left">${langControlHtml}${safeTitle ? `<span class="tn-block-title-badge">${escapedTitle}</span>` : ''}</div><div class="tn-block-header-right"><button type="button" class="tn-btn-action tn-btn-mention" data-block-id="${blockId}" data-lang="${safeLang}" data-title="${escapedTitle}" title="@ ile bahset">@</button><button type="button" class="tn-btn-action tn-btn-copy" data-block-id="${blockId}" title="Kodu Kopyala"><svg class="tn-icon-copy" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg><span class="tn-copy-text">Kopyala</span></button></div></div>`;
}

/**
 * Selective Renderer for each detected block type, backed by highlight.js
 */
function renderBlock(lang, content, escape, F, title = '', meta = {}) {
  const H = window.epTechnicalNotepadHighlighter || null;
  const rawLang = (lang || '').trim().toLowerCase();
  const hlEnabled = currentPadLangMode !== 'off';

  // 1. Markdown Bloğu (```markdown / ```md)
  if (rawLang === 'markdown' || rawLang === 'md') {
    let renderedMd = '';
    if (typeof window.marked !== 'undefined') {
      try {
        renderedMd = window.marked.parse(content);
      } catch (e) {
        renderedMd = `<pre>${escape(content)}</pre>`;
      }
    } else {
      renderedMd = `<pre>${escape(content)}</pre>`;
    }
    return `<div class="tn-block-wrapper type-markdown">${createBlockHeader('markdown', content, title, { ...meta, allowLangSelect: false })}<div class="tn-block-body tn-block-markdown">${renderedMd}</div></div>`;
  }

  // 2. Mermaid Bloğu (```mermaid - SVG Diyagramı)
  if (rawLang === 'mermaid') {
    return `<div class="tn-block-wrapper type-mermaid">${createBlockHeader('mermaid', content, title, { ...meta, allowLangSelect: false })}<div class="tn-block-body tn-block-mermaid"><div class="mermaid">${escape(content)}</div></div></div>`;
  }

  const hl = (codeStr, targetLang) => {
    if (!hlEnabled || !H) {
      return { html: escape(codeStr), language: targetLang === 'auto' ? 'plaintext' : targetLang, autoDetected: false };
    }
    return H.highlightCode(codeStr, targetLang);
  };

  // 3. XML Bloğu (```xml - Notepad++ XML Tools Formatı + highlight.js)
  if (rawLang === 'xml') {
    const formatRes = F.formatXmlRaw ? F.formatXmlRaw(content) : { success: true, result: content };
    if (!formatRes.success) {
      const coloredRaw = hl(content, 'xml');
      return `<div class="tn-block-wrapper type-xml">${createBlockHeader('xml', content, title, meta)}<div class="tn-block-body tn-block-xml"><div class="xml-error">${escape(formatRes.error)}</div><pre class="hljs language-xml">${coloredRaw.html}</pre></div></div>`;
    }
    const coloredXml = hl(formatRes.result, 'xml');
    return `<div class="tn-block-wrapper type-xml">${createBlockHeader('xml', formatRes.result || content, title, meta)}<div class="tn-block-body tn-block-xml"><pre class="hljs language-xml">${coloredXml.html}</pre></div></div>`;
  }

  // 4. JavaScript Bloğu (```js / ```javascript - Notepad++ JSTool Formatı + highlight.js)
  if (rawLang === 'js' || rawLang === 'javascript') {
    const formatRes = F.formatJs ? F.formatJs(content) : { success: true, result: content };
    if (!formatRes.success) {
      const coloredRaw = hl(content, 'javascript');
      return `<div class="tn-block-wrapper type-js">${createBlockHeader('javascript', content, title, meta)}<div class="tn-block-body tn-block-js"><div class="js-error">${escape(formatRes.error)}</div><pre class="hljs language-javascript">${coloredRaw.html}</pre></div></div>`;
    }
    const coloredJs = hl(formatRes.result, 'javascript');
    return `<div class="tn-block-wrapper type-js">${createBlockHeader('javascript', formatRes.result || content, title, meta)}<div class="tn-block-body tn-block-js"><pre class="hljs language-javascript">${coloredJs.html}</pre></div></div>`;
  }

  // 5. JSON Bloğu (```json - Pretty Print + Validation + highlight.js)
  if (rawLang === 'json') {
    let formattedJson = content;
    let jsonError = '';
    if (content && content.trim()) {
      try {
        formattedJson = JSON.stringify(JSON.parse(content), null, 2);
      } catch (e) {
        jsonError = `Bozuk JSON: ${e.message}`;
      }
    }
    const coloredJson = hl(formattedJson, 'json');
    const errBanner = jsonError ? `<div class="json-error">${escape(jsonError)}</div>` : '';
    return `<div class="tn-block-wrapper type-json">${createBlockHeader('json', formattedJson, title, meta)}<div class="tn-block-body tn-block-code">${errBanner}<pre class="hljs language-json">${coloredJson.html}</pre></div></div>`;
  }

  // 6. HTTP Bloğu (```http / ```https - highlight.js HTTP + sub-language body)
  if (rawLang === 'http' || rawLang === 'https') {
    const coloredHttp = hl(content, 'http');
    return `<div class="tn-block-wrapper type-http">${createBlockHeader('http', content, title, meta)}<div class="tn-block-body tn-block-code"><pre class="hljs language-http">${coloredHttp.html}</pre></div></div>`;
  }

  // 7. Tüm diğer diller veya etiketsiz / auto bloklar (highlight.js + otomatik algılama)
  let effectiveLang = rawLang;
  if (!effectiveLang) {
    effectiveLang =
      currentPadLangMode !== 'blocks' && currentPadLangMode !== 'auto' && currentPadLangMode !== 'off'
        ? currentPadLangMode
        : 'auto';
  }

  const hlRes = hl(content, effectiveLang);
  const resolvedLang = hlRes.language || 'plaintext';
  const typeClass = ['xml', 'json', 'http', 'javascript'].includes(resolvedLang)
    ? `type-${resolvedLang}`
    : 'type-code';

  return `<div class="tn-block-wrapper ${typeClass}">${createBlockHeader(resolvedLang, content, title, { ...meta, autoDetected: hlRes.autoDetected })}<div class="tn-block-body tn-block-code"><pre class="hljs language-${escape(resolvedLang)}">${hlRes.html}</pre></div></div>`;
}

/**
 * Live Notepad Rendering Pipeline
 * Uses caching and scroll preservation to ensure the right panel never shifts or jumps.
 */
let lastRenderedText = null;

async function renderLivePreview() {
  if (!isPreviewOpen || !padEditor) return;

  padEditor.callWithAce(async (ace) => {
    const rawText = ace.ace_exportText() || '';
    const renderKey = `${currentPadLangMode}\0${rawText}`;
    if (renderKey === lastRenderedText) {
      return; // Do NOT touch DOM if text & mode have not changed - stops ghost scroll jumping!
    }
    lastRenderedText = renderKey;

    const $container = $('#ep_tn_preview_content');
    const prevScrollTop = $container.scrollTop();

    const htmlOutput = parseMultiBlockNotepad(rawText);
    $container.html(htmlOutput);

    // Highlight fenced code blocks rendered inside ```markdown blocks
    const H = window.epTechnicalNotepadHighlighter;
    if (H && currentPadLangMode !== 'off') {
      $container.find('.tn-block-markdown pre code').each(function () {
        const $code = $(this);
        const classMatch = (this.className || '').match(/language-([\w#+.-]+)/i);
        const lang = classMatch ? classMatch[1] : 'auto';
        const res = H.highlightCode($code.text(), lang);
        $code.html(res.html).addClass(`hljs language-${res.language}`);
      });
    }

    // Restore scroll position
    $container.scrollTop(prevScrollTop);

    // Run Mermaid on any .mermaid containers
    if (typeof window.mermaid !== 'undefined') {
      const mermaidNodes = $container.find('.mermaid');
      if (mermaidNodes.length > 0) {
        try {
          await window.mermaid.run({
            nodes: mermaidNodes.toArray()
          });
          // Restore scroll again after Mermaid rendering
          $container.scrollTop(prevScrollTop);
        } catch (err) {
          console.warn('[Technical Notepad] Mermaid render warning:', err);
        }
      }
    }
  }, 'exportForNotepadPreview', true);
}

function queuePreviewUpdate() {
  if (!isPreviewOpen) return;
  clearTimeout(previewDebounceTimer);
  previewDebounceTimer = setTimeout(renderLivePreview, 250);
}

exports.aceEditEvent = (hookName, context) => {
  if (context && context.rep && context.rep.selStart) {
    lastCaretPos = [context.rep.selStart[0], context.rep.selStart[1]];
  }
  applyLeftPanelScrollbar();
  applyInnerPipeStyle();
  syncAuthorPipeStyles();

  const cs = (context && context.callstack) || {};
  const textChanged = Boolean(
    cs.docTextChanged ||
    cs.type === 'applyChangesToBase' ||
    cs.type === 'setBaseText' ||
    cs.type === 'handleClick'
  );

  if (textChanged) {
    queueEditorHighlight(90);
    if (isPreviewOpen) {
      queuePreviewUpdate();
    }
  }
};

/**
 * Toggle Notepad Preview Panel
 */
function togglePreview(open) {
  const shouldOpen = typeof open === 'boolean' ? open : !isPreviewOpen;
  isPreviewOpen = shouldOpen;

  const $panel = $('#ep_tn_preview_panel');
  const $btn = $('#ep_tn_btn_preview_toggle');

  if (isPreviewOpen) {
    $panel.removeClass('ep-tn-preview-hidden').css('display', 'flex');
    $('body').addClass('ep-tn-preview-active');
    $btn.addClass('active');
    showToast('Notepad önizleme paneli açıldı.', 'info');
    renderLivePreview();
    applyLeftPanelScrollbar();
    applyInnerPipeStyle();
  } else {
    $panel.addClass('ep-tn-preview-hidden').css('display', 'none');
    $('body').removeClass('ep-tn-preview-active');
    $btn.removeClass('active');
    showToast('Önizleme kapatıldı.', 'info');
    applyLeftPanelScrollbar();
    applyInnerPipeStyle();
  }
}

/**
 * Full Width Toggle
 */
function applyFullWidthState(full, showNotification = true) {
  isFullWidth = full;
  $('html, body, #editorcontainerbox').toggleClass('full-width-editor', isFullWidth);
  $('#ep_tn_btn_toggle_width').toggleClass('active', isFullWidth);

  try {
    const $outerIframe = $('iframe[name="ace_outer"]');
    if ($outerIframe.length) {
      const outerDoc = $outerIframe.contents();
      outerDoc.find('html, body, #outerdocbody').toggleClass('full-width-editor', isFullWidth);
      const $innerIframe = outerDoc.find('iframe[name="ace_inner"]');
      if ($innerIframe.length) {
        $innerIframe.contents().find('html, body, #innerdocbody').toggleClass('full-width-editor', isFullWidth);
      }
    }
  } catch (err) {
    console.debug('[Technical Notepad] Iframe width notice:', err);
  }

  localStorage.setItem('ep_tn_full_width', isFullWidth ? '1' : '0');

  if (showNotification) {
    showToast(isFullWidth ? 'Genişlik: Tam Ekran (%100)' : 'Genişlik: Standart (900px)', 'info');
  }
}

function toggleFullWidth() {
  applyFullWidthState(!isFullWidth, true);
}

/**
 * Inserts a new code block (or wraps selection) at the user's current cursor position.
 */
function insertCodeBlock(lang, defaultSnippet) {
  if (!padEditor) return;

  padEditor.callWithAce((ace) => {
    const sel = getCursorOrSelection(ace);
    if (sel.hasSelection) {
      const wrapped = `\`\`\`${lang}\n${sel.text.trim()}\n\`\`\`\n`;
      ace.ace_replaceRange(sel.start, sel.end, wrapped);
      showToast(`Seçilen alan \`\`\`${lang} bloğuna dönüştürüldü.`, 'success');
    } else {
      const rep = ace.ace_getRep();
      const caret = sel.start;
      const lineText = (rep.lines.atIndex(caret[0]) && rep.lines.atIndex(caret[0]).text) || '';

      let snippetToInsert = defaultSnippet;
      // If caret has non-empty text before it on the same line, start block on a new line
      if (caret[1] > 0 && lineText.substring(0, caret[1]).trim().length > 0) {
        snippetToInsert = '\n' + snippetToInsert;
      }
      // If caret has non-empty text after it on the same line, ensure block ends with a newline
      if (caret[1] < lineText.length && lineText.substring(caret[1]).trim().length > 0) {
        if (!snippetToInsert.endsWith('\n')) {
          snippetToInsert = snippetToInsert + '\n';
        }
      }

      ace.ace_replaceRange(caret, caret, snippetToInsert);
      showToast(`Yeni \`\`\`${lang} bloğu imleç konumuna eklendi.`, 'success');
    }

    ace.ace_focus();
  }, `insert_${lang}`, true);
}

/**
 * Safely imports file content directly at the current cursor position,
 * preserving existing notepad content.
 */
function handleNotepadFileImport() {
  const fileInput = document.getElementById('importfileinput');
  if (!fileInput || !fileInput.files || !fileInput.files.length) {
    showToast('Lütfen içe aktarmak için bir dosya seçin.', 'info');
    return;
  }

  const file = fileInput.files[0];
  const reader = new FileReader();

  reader.onload = function(evt) {
    let content = evt.target.result;
    if (typeof content !== 'string') {
      showToast('Dosya okunamadı.', 'error');
      return;
    }

    // Support Etherpad .etherpad export format if selected
    if (file.name.toLowerCase().endsWith('.etherpad')) {
      try {
        const parsed = JSON.parse(content);
        if (parsed && parsed.pad && parsed.pad.atext && parsed.pad.atext.text) {
          content = parsed.pad.atext.text;
        }
      } catch (e) {}
    }

    if (!padEditor) {
      showToast('Editör hazır değil.', 'error');
      return;
    }

    padEditor.callWithAce((ace) => {
      const sel = getCursorOrSelection(ace);
      const rep = ace.ace_getRep();
      const startPos = sel.start;
      const endPos = sel.end;

      let textToInsert = content;
      if (!sel.hasSelection) {
        const lineText = (rep.lines.atIndex(startPos[0]) && rep.lines.atIndex(startPos[0]).text) || '';
        if (startPos[1] > 0 && lineText.substring(0, startPos[1]).trim().length > 0) {
          textToInsert = '\n' + textToInsert;
        }
        if (startPos[1] < lineText.length && lineText.substring(startPos[1]).trim().length > 0) {
          if (!textToInsert.endsWith('\n')) {
            textToInsert = textToInsert + '\n';
          }
        }
      }

      ace.ace_replaceRange(startPos, endPos, textToInsert);
      ace.ace_focus();

      showToast(`"${file.name}" dosyası imleç konumuna aktarıldı.`, 'success');
    }, 'importAtCursor', true);

    // Close import popup
    $('#import_export').removeClass('popup-show');

    // Reset file input
    fileInput.value = '';
    $('#importsubmitinput').prop('disabled', true);
  };

  reader.onerror = function() {
    showToast('Dosya okunurken bir hata oluştu.', 'error');
  };

  reader.readAsText(file, 'UTF-8');
}

/**
 * Intercepts the default destructive import form and binds safe cursor-based import
 */
function bindImportInterception() {
  const form = document.getElementById('importform');
  const submitBtn = document.getElementById('importsubmitinput');
  const fileInput = document.getElementById('importfileinput');

  if (form && !form._ep_tn_bound) {
    form._ep_tn_bound = true;
    $(form).off('submit');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      handleNotepadFileImport();
      return false;
    }, true);
  }

  if (submitBtn && !submitBtn._ep_tn_bound) {
    submitBtn._ep_tn_bound = true;
    $(submitBtn).off('click');
    submitBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      handleNotepadFileImport();
      return false;
    }, true);
  }

  if (fileInput && !fileInput._ep_tn_bound) {
    fileInput._ep_tn_bound = true;
    fileInput.addEventListener('change', function() {
      if (this.files && this.files.length > 0) {
        $('#importsubmitinput').prop('disabled', false).addClass('throbbold');
        $('#importformfilediv').addClass('importformenabled');
        $('#importmessagefail').hide();
      }
    });
  }
}

/**
 * Formats selected code using dedicated language formatter
 */
function formatSelectedCode(lang, formatFn) {
  if (!padEditor) return;

  padEditor.callWithAce((ace) => {
    const sel = getSelectedOrFullText(ace);
    if (!sel.hasSelection) {
      showToast(`Lütfen biçimlendirmek istediğiniz ${lang.toUpperCase()} kodunu seçin.`, 'info');
      return;
    }

    const text = sel.text || '';
    const trimmed = text.trim();

    // Check if user selected code wrapped in ```lang ... ```
    const blockRegex = new RegExp(`^(\`\`\`${lang}\\s*\\n)([\\s\\S]*?)(\\n\`\`\`)$`, 'i');
    const match = trimmed.match(blockRegex);

    if (match) {
      const innerCode = match[2];
      const res = formatFn(innerCode);
      if (!res.success) {
        showToast(res.error || 'Biçimlendirme hatası.', 'error');
        return;
      }
      const newBlock = `${match[1]}${res.result}${match[3]}`;
      replaceText(ace, sel, newBlock);
      showToast(`${lang.toUpperCase()} bloğu başarıyla biçimlendirildi.`, 'success');
      return;
    }

    // Direct code format
    const res = formatFn(text);
    if (!res.success) {
      showToast(res.error || 'Biçimlendirme hatası.', 'error');
      return;
    }
    replaceText(ace, sel, res.result);
    showToast(`${lang.toUpperCase()} kodu başarıyla biçimlendirildi.`, 'success');
  }, `format_${lang}`, true);
}

exports.postToolbarInit = (hookName, context) => {
  const F = window.epTechnicalNotepadFormatters || {};

  // 1. Markdown Block (```markdown)
  $(document).on('click', '#ep_tn_btn_markdown', (e) => {
    e.preventDefault();
    const mdSnippet = '```markdown\n# Ana Konu\n## Alt Konu1\nAçıklama1\n## Alt Konu2\nAçıklama2\n```\n';
    insertCodeBlock('markdown', mdSnippet);
  });

  // 2. XML Block Insert (```xml)
  $(document).on('click', '#ep_tn_btn_insert_xml', (e) => {
    e.preventDefault();
    const xmlSnippet = '```xml\n<root>\n  <item id="1">Hello</item>\n</root>\n```\n';
    insertCodeBlock('xml', xmlSnippet);
  });

  // 3. XML Format (Notepad++ XML Tools)
  $(document).on('click', '#ep_tn_btn_format_xml', (e) => {
    e.preventDefault();
    formatSelectedCode('xml', (code) => {
      return F.formatXmlRaw ? F.formatXmlRaw(code) : F.formatXml(code);
    });
  });

  // 3b. JSON Block Insert (```json)
  $(document).on('click', '#ep_tn_btn_insert_json', (e) => {
    e.preventDefault();
    const jsonSnippet = '```json\n{\n  "service": "technical-notepad",\n  "status": "ok",\n  "version": 2\n}\n```\n';
    insertCodeBlock('json', jsonSnippet);
  });

  // 3c. HTTP Block Insert (```http)
  $(document).on('click', '#ep_tn_btn_insert_http', (e) => {
    e.preventDefault();
    const httpSnippet = '```http\nPOST /api/v1/items HTTP/1.1\nHost: api.example.com\nContent-Type: application/json\n\n{"id": 1, "active": true}\n```\n';
    insertCodeBlock('http', httpSnippet);
  });

  // 4. JS Block Insert (```js)
  $(document).on('click', '#ep_tn_btn_insert_js', (e) => {
    e.preventDefault();
    const jsSnippet = '```js\nfunction calculate(x, y) {\n  return x + y;\n}\n```\n';
    insertCodeBlock('js', jsSnippet);
  });

  // 5. JS Format (Notepad++ JSTool)
  $(document).on('click', '#ep_tn_btn_format_js', (e) => {
    e.preventDefault();
    formatSelectedCode('js', (code) => {
      return F.formatJs ? F.formatJs(code) : { success: true, result: code };
    });
  });

  // 6. Mermaid Block (```mermaid)
  $(document).on('click', '#ep_tn_btn_mermaid', (e) => {
    e.preventDefault();
    const mermaidSnippet = '```mermaid\ngraph TD\n    A[Mobile App] --> B[CRM]\n    A --> C[Billing]\n    B --> D[Campaign]\n```\n';
    insertCodeBlock('mermaid', mermaidSnippet);
  });

  // 6b. Pad-level Syntax Language / Mode Selector (ep_hljs style)
  $(document).on('change', '#ep_tn_lang_select', function () {
    const selectedMode = $(this).val() || 'blocks';
    setPadLanguageMode(selectedMode, true);
  });

  // 6c. Block-level Inline Language Selector in Preview Header
  $(document).on('change', '.tn-block-lang-select', function (e) {
    e.stopPropagation();
    const $sel = $(this);
    const newLang = ($sel.val() || '').toLowerCase();
    const isWholePad = $sel.attr('data-whole-pad') === '1';
    const startLine = parseInt($sel.attr('data-start-line'), 10);
    const title = ($sel.attr('data-title') || '').trim();

    if (isWholePad) {
      setPadLanguageMode(newLang || 'auto', true);
      return;
    }

    if (!padEditor || isNaN(startLine) || startLine < 0) return;

    padEditor.callWithAce((ace) => {
      const rep = ace.ace_getRep();
      if (!rep || !rep.lines || startLine >= rep.lines.length()) return;
      const lineObj = rep.lines.atIndex(startLine);
      const lineText = (lineObj && lineObj.text) || '';
      const indentMatch = lineText.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1] : '';
      const langPart = newLang === 'auto' ? '' : newLang;
      const titlePart = title ? (langPart ? `:${title}` : ` ${title}`) : '';
      const updatedFence = `${indent}\`\`\`${langPart}${titlePart}`;

      ace.ace_replaceRange([startLine, 0], [startLine, lineText.length], updatedFence);
    }, 'changeBlockLang', true);

    lastRenderedText = null;
    applyEditorSyntaxHighlight();
    if (isPreviewOpen) renderLivePreview();
    showToast(`Blok dili: ${newLang === 'auto' ? 'Otomatik Algıla' : newLang.toUpperCase()}`, 'info', 2000);
  });

  // 7. Full Width Toggle
  $(document).on('click', '#ep_tn_btn_toggle_width', (e) => {
    e.preventDefault();
    toggleFullWidth();
  });

  // 8. Preview Toggle
  $(document).on('click', '#ep_tn_btn_preview_toggle', (e) => {
    e.preventDefault();
    togglePreview();
  });

  // Close & Refresh
  $(document).on('click', '#ep_tn_preview_btn_close', (e) => {
    e.preventDefault();
    togglePreview(false);
  });

  $(document).on('click', '#ep_tn_preview_btn_refresh', (e) => {
    e.preventDefault();
    lastRenderedText = null; // force re-render
    renderLivePreview();
    showToast('Notepad önizleme yenilendi.', 'info');
  });

  // Block Copy Action
  $(document).on('click', '.tn-btn-copy', function(e) {
    e.preventDefault();
    e.stopPropagation();
    const $btn = $(this);
    const blockId = $btn.data('block-id');
    const code = (window.epTnBlockData && window.epTnBlockData[blockId]) || '';

    const notifyCopied = () => {
      const $label = $btn.find('.tn-copy-text');
      const orig = $label.text();
      $btn.addClass('copied');
      $label.text('Kopyalandı!');
      setTimeout(() => {
        $btn.removeClass('copied');
        $label.text(orig);
      }, 2000);
      showToast('Kod panoya kopyalandı.', 'success', 2000);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(notifyCopied).catch(() => {
        fallbackCopyText(code, notifyCopied);
      });
    } else {
      fallbackCopyText(code, notifyCopied);
    }
  });

  function fallbackCopyText(text, cb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      if (cb) cb();
    } catch (err) {
      showToast('Kopyalama başarısız oldu.', 'error');
    }
    document.body.removeChild(ta);
  }

  // Block Mention Action -> Put in Chat
  $(document).on('click', '.tn-btn-mention', function(e) {
    e.preventDefault();
    e.stopPropagation();
    const $btn = $(this);
    const lang = ($btn.data('lang') || 'code').toLowerCase();
    const title = ($btn.data('title') || '').trim();
    const mentionTag = title ? `@${title}: ` : `@${lang}: `;
    const mentionLabel = title || lang;

    // 1. Open chat panel if closed
    const $chatbox = $('#chatbox');
    if (!$chatbox.hasClass('visible')) {
      $('#chaticon').trigger('click');
    }

    // 2. Insert mention into chat textarea
    const $chatInput = $('#chatinput');
    const curVal = $chatInput.val() || '';
    const newVal = curVal ? (curVal.endsWith(' ') ? curVal + mentionTag : curVal + ' ' + mentionTag) : mentionTag;
    
    $chatInput.val(newVal);
    setTimeout(() => {
      $chatInput.trigger('focus');
      const pos = newVal.length;
      if ($chatInput[0] && $chatInput[0].setSelectionRange) {
        $chatInput[0].setSelectionRange(pos, pos);
      }
    }, 150);

    showToast(`@${mentionLabel} sohbete eklendi.`, 'info', 2000);
  });

  // Setup Import Interception
  bindImportInterception();
  setTimeout(bindImportInterception, 500);
  setTimeout(bindImportInterception, 1500);

  // When Import/Export button is clicked, save current caret position and ensure interception is active
  $(document).on('click', 'button[data-l10n-id="pad.toolbar.import_export.title"], .buttonicon-import_export', () => {
    bindImportInterception();
    updateLastCaret();
  });

  // Restore saved full-width & syntax language preferences
  setTimeout(() => {
    const saved = localStorage.getItem('ep_tn_full_width');
    if (saved === '1') {
      applyFullWidthState(true, false);
    }
    try {
      const savedLang = localStorage.getItem(getPadLangStorageKey());
      if (savedLang) {
        setPadLanguageMode(savedLang, false);
      }
    } catch (e) {}
  }, 300);
};
