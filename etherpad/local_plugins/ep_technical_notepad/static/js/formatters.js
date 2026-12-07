'use strict';

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Notepad++ "XML Tools" style hierarchical Pretty-Print & Syntax Validator
 */
function formatXml(xmlString, indentSize = 2) {
  if (!xmlString || !xmlString.trim()) {
    return { success: false, error: 'Biçimlendirilecek XML içeriği boş.' };
  }

  const trimmed = xmlString.trim();

  // 1. Check syntax with DOMParser
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(trimmed, 'application/xml');
  const parseError = xmlDoc.querySelector('parsererror');

  if (parseError) {
    const errorText = parseError.textContent || '';
    const lineMatch = errorText.match(/line\s+(\d+)/i);
    const colMatch = errorText.match(/column\s+(\d+)/i);
    let reason = errorText.split('\n')[0]
      .replace('This page contains the following errors:', '')
      .replace('Below is a rendering of the page up to the first error.', '')
      .trim();

    const lineInfo = lineMatch ? `Satır ${lineMatch[1]}` : '';
    const colInfo = colMatch ? `Sütun ${colMatch[1]}` : '';
    const location = [lineInfo, colInfo].filter(Boolean).join(', ');

    return {
      success: false,
      error: `Bozuk XML${location ? ` (${location})` : ''}: ${reason || 'Etiket veya kapanış sözdizimi hatası'}`
    };
  }

  // 2. Recursive DOM Serializer
  const INDENT = ' '.repeat(indentSize);
  const lines = [];

  const declMatch = trimmed.match(/^<\?xml[^>]*\?>/i);
  if (declMatch) {
    lines.push(declMatch[0]);
  }

  function serializeNode(node, depth) {
    const padding = INDENT.repeat(depth);

    switch (node.nodeType) {
      case Node.ELEMENT_NODE: {
        const tagName = node.tagName;
        let attrs = '';
        if (node.hasAttributes()) {
          for (let i = 0; i < node.attributes.length; i++) {
            const attr = node.attributes[i];
            attrs += ` ${attr.name}="${escapeHtml(attr.value)}"`;
          }
        }

        const childNodes = Array.from(node.childNodes).filter((child) => {
          return !(child.nodeType === Node.TEXT_NODE && !child.nodeValue.trim());
        });

        if (childNodes.length === 0) {
          lines.push(`${padding}&lt;${tagName}${attrs} /&gt;`);
        } else if (childNodes.length === 1 && childNodes[0].nodeType === Node.TEXT_NODE) {
          const text = escapeHtml(childNodes[0].nodeValue.trim());
          lines.push(`${padding}&lt;${tagName}${attrs}&gt;${text}&lt;/${tagName}&gt;`);
        } else {
          lines.push(`${padding}&lt;${tagName}${attrs}&gt;`);
          for (const child of childNodes) {
            serializeNode(child, depth + 1);
          }
          lines.push(`${padding}&lt;/${tagName}&gt;`);
        }
        break;
      }

      case Node.TEXT_NODE: {
        const val = escapeHtml(node.nodeValue.trim());
        if (val) {
          lines.push(`${padding}${val}`);
        }
        break;
      }

      case Node.COMMENT_NODE: {
        lines.push(`${padding}&lt;!--${escapeHtml(node.nodeValue)}--&gt;`);
        break;
      }

      case Node.CDATA_SECTION_NODE: {
        lines.push(`${padding}&lt;![CDATA[${escapeHtml(node.nodeValue)}]]&gt;`);
        break;
      }
    }
  }

  if (xmlDoc.documentElement) {
    serializeNode(xmlDoc.documentElement, 0);
  }

  return {
    success: true,
    result: lines.join('\n')
  };
}

/**
 * Raw XML text formatter for editor text replacement (plain text, unescaped)
 */
function formatXmlRaw(xmlString, indentSize = 2) {
  const res = formatXml(xmlString, indentSize);
  if (!res.success) return res;
  // Decode HTML entities back to raw XML
  const raw = res.result
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&');
  return { success: true, result: raw };
}

/**
 * Syntax colorizer for formatted XML in preview
 */
function colorizeXml(xmlHtml) {
  return xmlHtml
    .replace(/(&lt;[\/]?)([\w:-]+)/g, '$1<span class="xml-tag">$2</span>')
    .replace(/(\s+)([\w:-]+)(=)(&quot;.*?&quot;|&#039;.*?&#039;)/g, '$1<span class="xml-attr">$2</span>$3<span class="xml-val">$4</span>')
    .replace(/(&lt;!--.*?--&gt;)/g, '<span class="xml-comment">$1</span>');
}

/**
 * Notepad++ "JSTool" style JSFormat & Syntax Validator
 */
function formatJs(jsString, indentSize = 2) {
  if (!jsString || !jsString.trim()) {
    return { success: false, error: 'Biçimlendirilecek JavaScript kodu boş.' };
  }

  const code = jsString.trim();

  // Syntax check
  try {
    new Function(code);
  } catch (syntaxErr) {
    return {
      success: false,
      error: `Bozuk JS Sözdizimi: ${syntaxErr.message}`
    };
  }

  if (typeof window !== 'undefined' && typeof window.js_beautify === 'function') {
    try {
      const formatted = window.js_beautify(code, {
        indent_size: indentSize,
        indent_char: ' ',
        max_preserve_newlines: 2,
        preserve_newlines: true,
        keep_array_indentation: false,
        break_chained_methods: false,
        brace_style: 'collapse',
        space_before_conditional: true,
        unescape_strings: false,
        jslint_happy: false,
        end_with_newline: false
      });
      return { success: true, result: formatted };
    } catch (beautifyErr) {
      return { success: false, error: `JS Biçimlendirme Hatası: ${beautifyErr.message}` };
    }
  }

  return { success: true, result: code };
}

/**
 * Simple syntax colorizer for JavaScript in preview
 */
function colorizeJs(code) {
  let escaped = escapeHtml(code);
  // Highlight strings
  escaped = escaped.replace(/(&quot;.*?&quot;|&#039;.*?&#039;|`.*?`)/g, '<span class="js-str">$1</span>');
  // Highlight keywords
  const keywords = /\b(const|let|var|function|return|if|else|for|while|class|import|from|export|default|async|await|try|catch|new|this|typeof|switch|case|break)\b/g;
  escaped = escaped.replace(keywords, '<span class="js-kw">$1</span>');
  // Highlight numbers
  escaped = escaped.replace(/\b(\d+)\b/g, '<span class="js-num">$1</span>');
  // Highlight comments
  escaped = escaped.replace(/(\/\/.*?$)/gm, '<span class="js-comment">$1</span>');
  return escaped;
}

/**
 * Wraps text into Markdown code block
 */
function wrapInCodeBlock(text, lang = '') {
  const content = text && text.trim() ? text.trim() : `// ${lang} kodunuzu buraya ekleyin`;
  const tag = lang ? lang.toLowerCase() : '';
  return `\`\`\`${tag}\n${content}\n\`\`\``;
}

if (typeof window !== 'undefined') {
  window.epTechnicalNotepadFormatters = {
    formatXml,
    formatXmlRaw,
    colorizeXml,
    formatJs,
    colorizeJs,
    wrapInCodeBlock,
    escapeHtml
  };
}
