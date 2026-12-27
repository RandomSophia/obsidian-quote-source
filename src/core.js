// No filesystem, clipboard polling or network access. Pure editor transformations.
function normalize(text) {
    return String(text).replace(/^\s*>[ \t]?/gm, "").replace(/\[\^[^\]]+\]/g, "")
        .replace(/[\s\u3000]+/gu, "");
}
function sourceLine(text) {
    return /^ {0,3}(?:>[ \t]?)+[ \t]*\*\[\[[^\]\r\n]+\]\]\*[ \t]*$/u.test(String(text));
}
function hasSourceLine(text) {
    return String(text).split(/\r?\n/u).some(sourceLine);
}
function hasBlankLines(text) {
    const body = String(text).replace(/\r\n?/gu, "\n").replace(/\n+$/u, "");
    return body.split("\n").some(line => line.replace(/^ {0,3}(?:>[ \t]?)+/u, "").trim() === "");
}
function lineIndexAt(doc, offset) {
    const bounded = Math.max(0, Math.min(Number(offset) || 0, String(doc).length));
    return String(doc).slice(0, bounded).split("\n").length - 1;
}
function hasAttributionForSelection(doc, from, to) {
    const text = String(doc), start = Math.max(0, Math.min(Number(from) || 0, text.length));
    const end = Math.max(start, Math.min(Number(to) || start, text.length));
    if (inFence(text, start)) return false;
    const first = lineIndexAt(text, start), last = lineIndexAt(text, end > start ? end - 1 : start);
    const lines = text.split("\n"), isQuote = line => /^ {0,3}>/u.test(line);
    const selected = lines.slice(first, last + 1);
    if (!selected.some(isQuote) || !selected.every(line => isQuote(line) || !line.trim())) return false;
    const sourceIndexes = new Set(sourceLines(text).map(line => lineIndexAt(text, line.from)));
    for (let index = first; index <= last; index++) if (sourceIndexes.has(index)) return true;
    for (let index = last + 1; index < lines.length; index++) {
        if (sourceIndexes.has(index)) return true;
        if (!isQuote(lines[index])) return false;
    }
    return false;
}
function inFence(doc, offset) {
    let fence = null;
    for (const line of doc.slice(0, offset).split(/\r?\n/).slice(0, -1)) {
        const body = line.replace(/^\s*(?:>[ \t]?)+/, "");
        const m = body.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (!m) continue;
        if (!fence) fence = {char: m[1][0], length: m[1].length};
        else if (m[1][0] === fence.char && m[1].length >= fence.length && !m[2].trim()) fence = null;
    }
    return fence !== null;
}
function quotePaste(doc, from, to, raw) {
    if (!raw.trim() || raw.length > 1024 * 1024 || inFence(doc, from)) return null;
    if (/^ {0,3}(?:>[ \t]?)*(?:`{3,}|~{3,})/mu.test(raw)) return null;
    const start = doc.lastIndexOf("\n", from - 1) + 1;
    const end = doc.indexOf("\n", from);
    const line = doc.slice(start, end < 0 ? doc.length : end);
    const prefix = line.match(/^ {0,3}(?:>[ \t]?)+/)?.[0];
    const before = doc.slice(start, from);
    // Do not interrupt pasting into the middle of prose or existing links/code.
    const after = doc.slice(to, end < 0 ? doc.length : end);
    if (after.trim() || (prefix && from < start + prefix.length)) return null;
    if (!prefix && (before.trim() || !raw.split(/\r?\n/).filter(l=>l.trim()).every(l=>/^ {0,3}>[ \t]?/u.test(l)))) return null;
    if (/^ {0,3}(?:>[ \t]?)+(?:`{3,}|~{3,})/u.test(line)) return null;
    if (/[\[\]`]/.test(before.replace(/^ {0,3}(?:>[ \t]?)+/, ""))) return null;
    // A pasted web page often represents paragraph spacing as several empty
    // quote rows. Keep each non-empty paragraph as its own line, but remove
    // all empty rows so the quote block remains compact.
    const lines = raw.replace(/\r\n?/gu, "\n").replace(/\n+$/u, "").split("\n")
        .filter(l => l.replace(/^ {0,3}(?:>[ \t]?)+/u, "").trim() !== "");
    if (!lines.length) return null;
    let text = lines.join("\n");
    if (prefix) text = text.split("\n").map((l, i) => {
        const clean = l.replace(/^ {0,3}>[ \t]?/u, "");
        return i ? prefix + clean : clean;
    }).join("\n");
    // Clipboard already carries an attribution: preserve native paste untouched.
    if (hasSourceLine(raw) || /\[\^[^\]]+\]|^\s*>?\s*(?:—|来源[：:])/mu.test(raw)) return null;
    let blockStart = start;
    while(blockStart>0){const previousEnd=blockStart-1,previousStart=doc.lastIndexOf("\n",previousEnd-1)+1;
        if(!/^ {0,3}>/.test(doc.slice(previousStart,previousEnd)))break;blockStart=previousStart;}
    let blockEnd = end < 0 ? doc.length : end;
    while (blockEnd < doc.length && /^ {0,3}>/.test(doc.slice(blockEnd + 1).split("\n")[0])) {
        const next = doc.indexOf("\n", blockEnd + 1); blockEnd = next < 0 ? doc.length : next;
    }
    const block = doc.slice(blockStart, blockEnd);
    if (/\[\^[^\]]+\]|^\s*>\s*(?:—|来源[：:])/mu.test(block)) return null;
    if (/(?:\[\[[^\]\n]+\]\])(?:\*|<\/span>)?\s*$/mu.test(block)) return null;
    return {text, needle: normalize(raw)};
}
function sourceLink(path, resolved = false) {
    const p = String(path).replace(/\.md$/u, "");
    if (!p || /[\[\]|#\r\n]/u.test(p)) throw Error("Source path cannot be represented safely as a wiki link");
    const label = p.split("/").at(-1) || p;
    return resolved && p !== label ? `[[${p}|${label}]]` : `[[${label}]]`;
}
function sourceSuffix(source) {
    return `  \n> *${source}*`;
}
function normalizeFolders(folders) {
    if (!Array.isArray(folders)) return [];
    const cleaned = folders
        .filter(folder => typeof folder === "string")
        .map(folder => folder.trim().replace(/^\/+|\/+$/gu, ""))
        .filter(Boolean);
    return [...new Set(cleaned)].sort((a, b) => a.localeCompare(b));
}
function matches(text, candidates) {
    const needle = normalize(text);
    if (needle.length < 20) return [];
    return candidates.filter(c => normalize(c.content).includes(needle));
}
function rankSources(files) {
    return files.slice().sort((a,b) => a.path.localeCompare(b.path));
}
function sourceLines(doc) {
    const result = [];
    let from = 0, fence = null, frontmatter = false;
    for (const [index, text] of String(doc).split("\n").entries()) {
        const line = text.replace(/\r$/u, "");
        if (index === 0 && line === "---") frontmatter = true;
        else if (frontmatter && /^(---|\.\.\.)$/u.test(line)) frontmatter = false;
        else if (!frontmatter) {
            const prefix = line.match(/^ {0,3}(?:>[ \t]?)+/)?.[0] || "";
            // A quoted code fence ends when leaving its quote container.
            if (fence?.quoted && !prefix) fence = null;
            const body = line.slice(prefix.length), delimiter = body.match(/^ {0,3}(`{3,}|~{3,})(.*)$/u);
            if (delimiter) {
                if (!fence) fence = {char:delimiter[1][0], length:delimiter[1].length, quoted:!!prefix};
                else if (delimiter[1][0] === fence.char && delimiter[1].length >= fence.length && !delimiter[2].trim()) fence = null;
            } else if (!fence && !/^(?: {4}|\t)/u.test(body) && /^ {0,3}(?:>[ \t]?)+[ \t]*\*\[\[[^\]\r\n]+\]\]\*[ \t]*$/u.test(line)) {
                const star = line.indexOf("*", prefix.length);
                result.push({from, contentFrom:from + star, contentTo:from + line.trimEnd().length});
            }
        }
        from += text.length + 1;
    }
    return result;
}
module.exports = {normalize, hasSourceLine, hasBlankLines, hasAttributionForSelection, inFence, quotePaste, sourceLink, sourceSuffix, normalizeFolders, matches, sourceLines, rankSources};
