'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.epTechnicalNotepadHighlighter = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  /**
   * Supported languages exposed in toolbar & block selectors.
   * Built-in highlight.js common bundle + locally bundled http, dockerfile, properties, nginx.
   */
  const SUPPORTED_LANGUAGES = [
    { id: 'xml', label: 'XML / HTML' },
    { id: 'json', label: 'JSON' },
    { id: 'http', label: 'HTTP' },
    { id: 'javascript', label: 'JavaScript' },
    { id: 'typescript', label: 'TypeScript' },
    { id: 'sql', label: 'SQL' },
    { id: 'yaml', label: 'YAML' },
    { id: 'bash', label: 'Bash / Shell' },
    { id: 'python', label: 'Python' },
    { id: 'java', label: 'Java' },
    { id: 'csharp', label: 'C# / .NET' },
    { id: 'css', label: 'CSS' },
    { id: 'dockerfile', label: 'Dockerfile' },
    { id: 'nginx', label: 'Nginx' },
    { id: 'properties', label: 'Properties / Env' },
    { id: 'markdown', label: 'Markdown' },
    { id: 'diff', label: 'Diff' },
    { id: 'go', label: 'Go' },
    { id: 'rust', label: 'Rust' },
    { id: 'plaintext', label: 'Plain Text' }
  ];

  const AUTO_DETECT_SUBSET = [
    'xml',
    'json',
    'http',
    'javascript',
    'typescript',
    'sql',
    'yaml',
    'bash',
    'css',
    'python',
    'java',
    'csharp',
    'dockerfile',
    'nginx',
    'properties',
    'ini',
    'diff',
    'go',
    'rust'
  ];

  const LANGUAGE_ALIASES = {
    js: 'javascript',
    jsx: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    html: 'xml',
    htm: 'xml',
    xhtml: 'xml',
    svg: 'xml',
    soap: 'xml',
    wsdl: 'xml',
    xsd: 'xml',
    https: 'http',
    rest: 'http',
    yml: 'yaml',
    sh: 'bash',
    shell: 'bash',
    zsh: 'bash',
    py: 'python',
    cs: 'csharp',
    'c#': 'csharp',
    dotnet: 'csharp',
    md: 'markdown',
    docker: 'dockerfile',
    env: 'properties',
    prop: 'properties',
    props: 'properties',
    conf: 'nginx',
    text: 'plaintext',
    txt: 'plaintext',
    plain: 'plaintext',
    none: 'plaintext'
  };

  /**
   * Canonical CSS Custom Highlight API group names used inside ace_inner editor.
   */
  const TOKEN_GROUPS = [
    'hljs-comment',
    'hljs-keyword',
    'hljs-string',
    'hljs-number',
    'hljs-tag',
    'hljs-name',
    'hljs-attr',
    'hljs-built_in',
    'hljs-title',
    'hljs-variable',
    'hljs-meta',
    'hljs-operator',
    'hljs-addition',
    'hljs-deletion',
    'hljs-fence'
  ];

  const CLASS_TO_GROUP = {
    'hljs-comment': 'hljs-comment',
    'hljs-quote': 'hljs-comment',
    'hljs-keyword': 'hljs-keyword',
    'hljs-selector-tag': 'hljs-keyword',
    'hljs-template-tag': 'hljs-keyword',
    'hljs-doctype': 'hljs-keyword',
    'hljs-string': 'hljs-string',
    'hljs-regexp': 'hljs-string',
    'hljs-template-variable': 'hljs-string',
    'hljs-subst': 'hljs-string',
    'hljs-number': 'hljs-number',
    'hljs-literal': 'hljs-number',
    'hljs-tag': 'hljs-tag',
    'hljs-name': 'hljs-name',
    'hljs-attr': 'hljs-attr',
    'hljs-attribute': 'hljs-attr',
    'hljs-property': 'hljs-attr',
    'hljs-built_in': 'hljs-built_in',
    'hljs-type': 'hljs-built_in',
    'hljs-class': 'hljs-built_in',
    'hljs-title': 'hljs-title',
    'hljs-section': 'hljs-title',
    'hljs-selector-id': 'hljs-title',
    'hljs-selector-class': 'hljs-title',
    'hljs-variable': 'hljs-variable',
    'hljs-params': 'hljs-variable',
    'hljs-symbol': 'hljs-variable',
    'hljs-bullet': 'hljs-variable',
    'hljs-link': 'hljs-variable',
    'hljs-meta': 'hljs-meta',
    'hljs-operator': 'hljs-operator',
    'hljs-punctuation': 'hljs-operator',
    'hljs-addition': 'hljs-addition',
    'hljs-deletion': 'hljs-deletion'
  };

  const MAX_CACHE_SIZE = 250;
  const tokenCache = new Map();

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function decodeHtmlEntities(str) {
    if (!str || str.indexOf('&') === -1) return str || '';
    return str
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;|&#0?39;/g, "'")
      .replace(/&#x2F;/g, '/')
      .replace(/&amp;/g, '&');
  }

  function getHljs(hljsRef) {
    if (hljsRef) return hljsRef;
    if (typeof globalThis !== 'undefined' && globalThis.hljs) return globalThis.hljs;
    if (typeof window !== 'undefined' && window.hljs) return window.hljs;
    return null;
  }

  function normalizeLanguage(lang, hljsRef) {
    const raw = (lang || '').trim().toLowerCase();
    if (!raw || raw === 'auto' || raw === 'detect') return 'auto';
    if (raw === 'off' || raw === 'blocks') return raw;
    if (raw === 'mermaid') return 'mermaid';

    const mapped = LANGUAGE_ALIASES[raw] || raw;
    const hljs = getHljs(hljsRef);
    if (hljs && typeof hljs.getLanguage === 'function') {
      if (hljs.getLanguage(mapped)) return mapped;
      if (hljs.getLanguage(raw)) return raw;
    }
    return mapped;
  }

  /**
   * Deterministic high-confidence heuristics for XML, JSON, HTTP, SQL
   * before falling back to highlight.js highlightAuto().
   */
  function detectLanguage(code, hljsRef) {
    const trimmed = (code || '').trim();
    if (!trimmed) {
      return { language: 'plaintext', autoDetected: true, relevance: 0 };
    }

    // 1. HTTP Request or Response
    if (
      /^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS|CONNECT|TRACE)\s+\S+\s+HTTP\/[123](?:\.[01])?(?:\r?\n|$)/.test(trimmed) ||
      /^HTTP\/[123](?:\.[01])?\s+\d{3}\b/.test(trimmed)
    ) {
      return { language: 'http', autoDetected: true, relevance: 15 };
    }
    if (
      /^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)\s+\/\S*/.test(trimmed) &&
      /\n[A-Za-z][A-Za-z0-9-]*:\s+\S+/.test(trimmed)
    ) {
      return { language: 'http', autoDetected: true, relevance: 12 };
    }

    // 2. Strict JSON object or array
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed !== null && typeof parsed === 'object') {
          return { language: 'json', autoDetected: true, relevance: 15 };
        }
      } catch (e) {
        // Not valid JSON; let other checks or highlightAuto decide
      }
    }

    // 3. XML / HTML / SOAP
    if (/^<\?xml\b/i.test(trimmed) || /^<!DOCTYPE\s+html\b/i.test(trimmed)) {
      return { language: 'xml', autoDetected: true, relevance: 15 };
    }
    if (
      /^<[A-Za-z_][\w:.-]*(?:\s[^>]*)?\/?>/.test(trimmed) &&
      (/<\/[A-Za-z_][\w:.-]+\s*>\s*$/.test(trimmed) || /\/>\s*$/.test(trimmed))
    ) {
      return { language: 'xml', autoDetected: true, relevance: 12 };
    }

    // 4. SQL statements
    if (
      /^(?:SELECT|INSERT\s+INTO|UPDATE\s+[\w."`]+\s+SET|DELETE\s+FROM|CREATE\s+(?:TABLE|INDEX|VIEW|OR\s+REPLACE)|ALTER\s+TABLE|DROP\s+(?:TABLE|VIEW|INDEX)|WITH\s+\w+\s+AS)\b/i.test(trimmed)
    ) {
      return { language: 'sql', autoDetected: true, relevance: 12 };
    }

    // 5. Highlight.js statistical auto-detection on curated subset
    const hljs = getHljs(hljsRef);
    if (hljs && typeof hljs.highlightAuto === 'function') {
      try {
        const subset = AUTO_DETECT_SUBSET.filter((l) => !hljs.getLanguage || hljs.getLanguage(l));
        const res = hljs.highlightAuto(trimmed, subset.length ? subset : undefined);
        if (res && res.language && (res.relevance || 0) >= 2) {
          return {
            language: res.language,
            autoDetected: true,
            relevance: res.relevance || 0
          };
        }
      } catch (e) {
        // Fall through to plaintext
      }
    }

    return { language: 'plaintext', autoDetected: true, relevance: 0 };
  }

  /**
   * Highlights code into safe HTML with highlight.js spans.
   */
  function highlightCode(code, requestedLang, hljsRef) {
    const text = code == null ? '' : String(code);
    const hljs = getHljs(hljsRef);
    const norm = normalizeLanguage(requestedLang, hljs);

    if (norm === 'plaintext' || norm === 'off') {
      return {
        html: escapeHtml(text),
        language: 'plaintext',
        requestedLang: norm,
        autoDetected: false,
        relevance: 0
      };
    }

    if (!hljs || typeof hljs.highlight !== 'function') {
      return {
        html: escapeHtml(text),
        language: norm === 'auto' ? 'plaintext' : norm,
        requestedLang: norm,
        autoDetected: norm === 'auto',
        relevance: 0
      };
    }

    let targetLang = norm;
    let autoDetected = false;
    let relevance = 0;

    if (norm === 'auto') {
      const detected = detectLanguage(text, hljs);
      targetLang = detected.language;
      autoDetected = true;
      relevance = detected.relevance;
    } else if (typeof hljs.getLanguage === 'function' && !hljs.getLanguage(targetLang)) {
      const detected = detectLanguage(text, hljs);
      targetLang = detected.language;
      autoDetected = true;
      relevance = detected.relevance;
    }

    if (!targetLang || targetLang === 'plaintext') {
      return {
        html: escapeHtml(text),
        language: 'plaintext',
        requestedLang: norm,
        autoDetected,
        relevance
      };
    }

    try {
      const res = hljs.highlight(text, { language: targetLang, ignoreIllegals: true });
      return {
        html: res.value,
        language: targetLang,
        requestedLang: norm,
        autoDetected,
        relevance: res.relevance || relevance
      };
    } catch (e) {
      return {
        html: escapeHtml(text),
        language: 'plaintext',
        requestedLang: norm,
        autoDetected,
        relevance: 0
      };
    }
  }

  function resolveTokenGroup(classAttr) {
    if (!classAttr) return null;
    const classes = classAttr.split(/\s+/);
    for (let i = 0; i < classes.length; i++) {
      const cls = classes[i];
      if (CLASS_TO_GROUP[cls]) {
        return CLASS_TO_GROUP[cls];
      }
      if (cls.indexOf('hljs-') === 0) {
        const base = cls.split('_')[0];
        if (CLASS_TO_GROUP[base]) return CLASS_TO_GROUP[base];
      }
    }
    return null;
  }

  /**
   * Parses highlight.js HTML output into per-line token spans:
   * returns Array<Array<{ start: number, end: number, group: string }>>
   */
  function parseHljsHtmlToLineTokens(hljsHtml) {
    const lines = [[]];
    if (!hljsHtml) return lines;

    const stack = [];
    let lineIdx = 0;
    let col = 0;

    const tokenRegex = /<span\s+class="([^"]*)">|<\/span>|([^<]+)/g;
    let match;

    while ((match = tokenRegex.exec(hljsHtml)) !== null) {
      if (match[1] !== undefined) {
        stack.push(resolveTokenGroup(match[1]));
      } else if (match[0] === '</span>') {
        if (stack.length > 0) stack.pop();
      } else if (match[2] !== undefined) {
        const text = decodeHtmlEntities(match[2]);
        let activeGroup = null;
        for (let s = stack.length - 1; s >= 0; s--) {
          if (stack[s]) {
            activeGroup = stack[s];
            break;
          }
        }

        const parts = text.split('\n');
        for (let p = 0; p < parts.length; p++) {
          if (p > 0) {
            lineIdx++;
            col = 0;
            lines.push([]);
          }
          const segment = parts[p];
          if (segment.length > 0) {
            if (activeGroup) {
              const curLine = lines[lineIdx];
              const prev = curLine.length > 0 ? curLine[curLine.length - 1] : null;
              if (prev && prev.group === activeGroup && prev.end === col) {
                prev.end = col + segment.length;
              } else {
                curLine.push({
                  start: col,
                  end: col + segment.length,
                  group: activeGroup
                });
              }
            }
            col += segment.length;
          }
        }
      }
    }

    return lines;
  }

  /**
   * Cached tokenization for a code region (used by in-editor CSS.highlights).
   */
  function extractLineTokens(code, lang, hljsRef) {
    const norm = normalizeLanguage(lang, hljsRef);
    const cacheKey = `${norm}\0${code}`;
    if (tokenCache.has(cacheKey)) {
      return tokenCache.get(cacheKey);
    }

    const res = highlightCode(code, norm, hljsRef);
    const tokensPerLine =
      res.language === 'plaintext'
        ? String(code || '').split('\n').map(() => [])
        : parseHljsHtmlToLineTokens(res.html);

    const entry = {
      tokensPerLine,
      language: res.language,
      autoDetected: res.autoDetected
    };

    if (tokenCache.size >= MAX_CACHE_SIZE) {
      const oldestKey = tokenCache.keys().next().value;
      tokenCache.delete(oldestKey);
    }
    tokenCache.set(cacheKey, entry);
    return entry;
  }

  /**
   * Parses markdown fenced code blocks (```lang[:title] ... ```) from an array of lines.
   */
  function parseFencedBlocks(lines) {
    const blocks = [];
    let inBlock = false;
    let startLine = -1;
    let blockLang = '';
    let blockTitle = '';

    for (let i = 0; i < lines.length; i++) {
      const trimmed = (lines[i] || '').trim();
      if (!inBlock) {
        if (trimmed.startsWith('```')) {
          inBlock = true;
          startLine = i;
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
        }
      } else {
        if (trimmed === '```') {
          blocks.push({
            startLine,
            endLine: i,
            contentStartLine: startLine + 1,
            contentEndLine: i - 1,
            lang: blockLang,
            title: blockTitle,
            isClosed: true
          });
          inBlock = false;
          startLine = -1;
          blockLang = '';
          blockTitle = '';
        }
      }
    }

    if (inBlock) {
      blocks.push({
        startLine,
        endLine: lines.length - 1,
        contentStartLine: startLine + 1,
        contentEndLine: lines.length - 1,
        lang: blockLang,
        title: blockTitle,
        isClosed: false
      });
    }

    return blocks;
  }

  /**
   * Computes the complete in-editor highlighting plan for a pad's lines and mode.
   *
   * Modes:
   *  - 'off'    : No syntax highlighting
   *  - 'blocks' : Highlight only ``` fenced blocks (explicit or auto-detected)
   *  - 'auto'   : If fenced blocks exist, highlight them; otherwise auto-detect & highlight entire pad
   *  - '<lang>' : If no fenced blocks, highlight entire pad in <lang>; if fenced blocks exist,
   *               use block's explicit lang or fall back to <lang>
   */
  function computeEditorHighlightPlan(lines, padMode, hljsRef) {
    const mode = normalizeLanguage(padMode || 'blocks', hljsRef);
    const lineTokensByLine = new Map();

    if (mode === 'off' || !lines || lines.length === 0) {
      return {
        mode,
        detectedPadLang: null,
        isCodeMode: false,
        lineTokensByLine,
        blocks: []
      };
    }

    const blocks = parseFencedBlocks(lines);

    // Pure pad-level highlighting (no fenced blocks, pad mode is 'auto' or an explicit language)
    if (blocks.length === 0 && mode !== 'blocks') {
      const fullText = lines.join('\n');
      if (!fullText.trim()) {
        return {
          mode,
          detectedPadLang: null,
          isCodeMode: mode !== 'auto',
          lineTokensByLine,
          blocks: []
        };
      }

      const extracted = extractLineTokens(fullText, mode, hljsRef);
      for (let i = 0; i < extracted.tokensPerLine.length; i++) {
        if (extracted.tokensPerLine[i].length > 0) {
          lineTokensByLine.set(i, extracted.tokensPerLine[i]);
        }
      }

      return {
        mode,
        detectedPadLang: extracted.language,
        isCodeMode: extracted.language !== 'plaintext',
        lineTokensByLine,
        blocks: []
      };
    }

    // Block-level highlighting (fenced blocks)
    for (let b = 0; b < blocks.length; b++) {
      const blk = blocks[b];
      const openLineText = lines[blk.startLine] || '';
      if (openLineText.length > 0) {
        lineTokensByLine.set(blk.startLine, [
          { start: 0, end: openLineText.length, group: 'hljs-fence' }
        ]);
      }

      if (blk.isClosed) {
        const closeLineText = lines[blk.endLine] || '';
        if (closeLineText.length > 0) {
          lineTokensByLine.set(blk.endLine, [
            { start: 0, end: closeLineText.length, group: 'hljs-fence' }
          ]);
        }
      }

      if (blk.contentStartLine <= blk.contentEndLine) {
        const blockContent = lines.slice(blk.contentStartLine, blk.contentEndLine + 1).join('\n');
        let effectiveLang = blk.lang;
        if (!effectiveLang) {
          effectiveLang = mode !== 'blocks' && mode !== 'auto' ? mode : 'auto';
        }

        if (effectiveLang === 'mermaid') {
          continue;
        }

        const extracted = extractLineTokens(blockContent, effectiveLang, hljsRef);
        blk.resolvedLang = extracted.language;
        blk.autoDetected = extracted.autoDetected;

        for (let offset = 0; offset < extracted.tokensPerLine.length; offset++) {
          const toks = extracted.tokensPerLine[offset];
          if (toks.length > 0) {
            lineTokensByLine.set(blk.contentStartLine + offset, toks);
          }
        }
      }
    }

    return {
      mode,
      detectedPadLang: null,
      isCodeMode: false,
      lineTokensByLine,
      blocks
    };
  }

  return {
    SUPPORTED_LANGUAGES,
    AUTO_DETECT_SUBSET,
    TOKEN_GROUPS,
    escapeHtml,
    decodeHtmlEntities,
    normalizeLanguage,
    detectLanguage,
    highlightCode,
    parseHljsHtmlToLineTokens,
    extractLineTokens,
    parseFencedBlocks,
    computeEditorHighlightPlan
  };
});

