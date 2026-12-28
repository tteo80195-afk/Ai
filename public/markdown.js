// A small Markdown renderer for model output. Everything is HTML-escaped
// before any tag is added, so model text can never inject markup.

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

// The server an address really leads to: not the name before "@", not the port.
const hostOf = (url) =>
  /^https?:\/\/([^/?#\\]*)/i.exec(url)?.[1].replace(/^.*@/, "").replace(/:\d*$/, "").replace(/^www\./i, "") ?? "";

// Whether the text names that server itself, and not one that merely contains
// its name, as „banko.lt“ contains „o.lt“.
const names = (label, host) =>
  new RegExp(`(?<![\\p{L}\\p{N}-])(?<![\\p{L}\\p{N}]\\.)(?:www\\.)?${host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}-]|\\.[\\p{L}\\p{N}])`, "iu").test(label);

// A link whose text is not its address also shows where it really leads, so
// that text planted in a web page or a file cannot dress up one site as
// another.
function link(url, label) {
  const anchor = `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const host = hostOf(url);
  const disguised = /^https?:\/\/[^/?#\\]*@/i.test(url);
  if (!host || (!disguised && (label === url || names(label, host)))) return anchor;
  return `${anchor}<span class="host"> (${host})</span>`;
}

function inline(source) {
  // Code spans are set aside first so their contents are left untouched.
  const spans = [];
  let text = source.replace(/\u0000/g, "").replace(/`([^`\n]+)`/g, (_, code) => {
    spans.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000${spans.length - 1}\u0000`;
  });
  text = escapeHtml(text);
  // Numbered citations, written by Grok as [[1]](url).
  text = text.replace(/\[\[(\d+)\]\]\((https?:\/\/[^\s)\u0000]+)\)/g, (_, number, url) => {
    const host = hostOf(url);
    spans.push(`<a class="cite" href="${url}" title="${host}" target="_blank" rel="noopener noreferrer">[${number}]</a>`);
    return `\u0000${spans.length - 1}\u0000`;
  });
  text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)\u0000]+|mailto:[^\s)\u0000]+)\)/g, (_, label, url) => {
    spans.push(link(url, label));
    return `\u0000${spans.length - 1}\u0000`;
  });
  // An address stops where a span set aside above begins: one inside an
  // attribute would close it early and let the text add attributes of its own.
  text = text.replace(/https?:\/\/[^\s<\u0000]+[^\s<.,;:!?)\]\u0000]/g, (url) => {
    spans.push(link(url, url));
    return `\u0000${spans.length - 1}\u0000`;
  });
  text = text
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*\n]*)\*(?=$|[\s.,;:!?)])/g, "$1<em>$2</em>")
    .replace(/(^|[\s(])_([^_\s][^_\n]*)_(?=$|[\s.,;:!?)])/g, "$1<em>$2</em>");
  // A span can hold another (a code span as a link's text), so expand until
  // none are left.
  const placeholder = /\u0000(\d+)\u0000/g;
  for (let pass = 0; pass < 5 && text.includes("\u0000"); pass++) {
    text = text.replace(placeholder, (_, index) => spans[Number(index)]);
  }
  return text;
}

function cells(row) {
  return row
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function blocks(text) {
  const lines = text.split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === "") {
      i++;
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      i++;
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push("<hr>");
      i++;
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1])) {
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(cells(lines[i]));
        i++;
      }
      out.push(
        `<div class="table-wrap"><table><thead><tr>${head
          .map((cell) => `<th>${inline(cell)}</th>`)
          .join("")}</tr></thead><tbody>${rows
          .map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quoted = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quoted.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      out.push(`<blockquote>${blocks(quoted.join("\n"))}</blockquote>`);
      continue;
    }

    if (LIST_ITEM.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items = [];
      while (i < lines.length) {
        const item = LIST_ITEM.exec(lines[i]);
        if (item) {
          const depth = Math.min(2, Math.floor(item[1].replace(/\t/g, "  ").length / 2));
          items.push({ depth, text: item[3] });
        } else if (lines[i].trim() !== "" && /^\s+/.test(lines[i]) && items.length) {
          items[items.length - 1].text += ` ${lines[i].trim()}`;
        } else {
          break;
        }
        i++;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(
        `<${tag}>${items
          .map((item) => `<li${item.depth ? ` class="d${item.depth}"` : ""}>${inline(item.text)}</li>`)
          .join("")}</${tag}>`,
      );
      continue;
    }

    const paragraph = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4})\s/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !LIST_ITEM.test(lines[i])
    ) {
      paragraph.push(lines[i]);
      i++;
    }
    out.push(`<p>${paragraph.map(inline).join("<br>")}</p>`);
  }

  return out.join("");
}

function codeBlock(language, code) {
  return `<div class="code"><div class="code-head"><span>${escapeHtml(
    language || "kodas",
  )}</span><button type="button" data-copy>Kopijuoti</button></div><pre><code>${escapeHtml(
    code,
  )}</code></pre></div>`;
}

// Renders Markdown to HTML. A code fence still open at the end of the text
// (the answer is streaming) is shown as a code block.
export function renderMarkdown(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let prose = [];
  let fence = null;

  const flush = () => {
    if (prose.length) out.push(blocks(prose.join("\n")));
    prose = [];
  };

  for (const line of lines) {
    if (fence) {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
      if (close && close[1][0] === fence.mark[0] && close[1].length >= fence.mark.length) {
        out.push(codeBlock(fence.language, fence.lines.join("\n")));
        fence = null;
      } else {
        fence.lines.push(line);
      }
      continue;
    }
    const open = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/.exec(line);
    if (open) {
      flush();
      fence = { mark: open[1], language: open[2], lines: [] };
    } else {
      prose.push(line);
    }
  }
  flush();
  if (fence) out.push(codeBlock(fence.language, fence.lines.join("\n")));
  return out.join("");
}
