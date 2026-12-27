const core = require("./core");
const {StateField, Prec} = require("@codemirror/state");
const {Decoration, EditorView, ViewPlugin, WidgetType} = require("@codemirror/view");
const {editorLivePreviewField} = require("obsidian");

function live(state) { return state.field(editorLivePreviewField, false) === true; }
function sourceRecords(state) {
    return core.sourceLines(state.doc.toString()).map(line => ({...line, to:state.doc.lineAt(line.from).to}));
}
function changedSources(previous, tr) {
    let rebuild = false;
    tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
        if (/[>*`~\r\n\[\]\-]/u.test(inserted.toString())
            || /[>*`~\r\n\[\]\-]/u.test(tr.startState.doc.sliceString(from, to))
            || /^ {0,3}(?:>[ \t]?)*(?:`{3,}|~{3,})|^(?:---|\.\.\.)$/u.test(tr.startState.doc.lineAt(from).text)
            || previous.some(line => from <= line.to && to >= line.from)) rebuild = true;
    });
    return rebuild ? sourceRecords(tr.state) : previous.map(line => ({
        from:tr.changes.mapPos(line.from, 1), to:tr.changes.mapPos(line.to, -1),
        contentFrom:tr.changes.mapPos(line.contentFrom, 1), contentTo:tr.changes.mapPos(line.contentTo, -1),
    }));
}
function selectedSources(state, sources) {
    return new Set(sources.filter(line => state.selection.ranges.some(range =>
        range.from <= line.to && range.to >= line.from)).map(line => line.from));
}

class SourceInline extends WidgetType {
    constructor(line, text, app) { super(); this.line = line; this.text = text; this.app = app; }
    eq(other) { return this.text === other.text && this.line.contentFrom === other.line.contentFrom; }
    toDOM(view) {
        const element = view.dom.ownerDocument.createElement("span");
        element.className = "quote-source-inline";
        // A conservative first-frame width keeps the inline widget beside >.
        // Visible widths are then measured in CM's read/write cycle below.
        element.style.width = "calc(100% - 2em)";
        const raw = this.text.match(/\[\[([^\]\r\n]+)\]\]/u)?.[1] ?? "";
        const [target, alias] = raw.split("|");
        const link = element.appendChild(element.ownerDocument.createElement("a"));
        link.className = "internal-link quote-source-text";
        link.setAttribute("data-href", target);
        link.setAttribute("href", target);
        link.textContent = alias || target.split("/").pop();
        link.addEventListener("click", event => {
            event.preventDefault(); event.stopPropagation();
            const leaf = this.app?.workspace?.getLeavesOfType?.("markdown")?.find(leaf =>
                leaf.view?.containerEl?.contains?.(view.dom));
            const origin = leaf?.view?.file?.path ?? this.app?.workspace?.getActiveFile?.()?.path ?? "";
            this.app?.workspace?.openLinkText?.(target, origin, event.metaKey || event.ctrlKey);
        });
        element.addEventListener("mousedown", event => {
            if (event.target.closest("a")) return;
            event.preventDefault();
            view.dispatch({selection:{anchor:this.line.contentFrom}});
            view.focus();
        });
        return element;
    }
    ignoreEvent() { return true; }
}

function decorations(state, sources, selected, app) {
    if (!live(state)) return Decoration.none;
    const ranges = [];
    for (const line of sources) {
        if (selected.has(line.from)) continue; // Native Markdown editing.
        // Replace only the attribution text, never the quote prefix, line or
        // line break. Crucially, no line decoration sets text-align on .cm-line.
        // Native Live Preview may later replace the same Markdown range.
        // Keep the visible source AFTER that non-inclusive hidden range, so
        // another replacement cannot swallow the label along with the syntax.
        ranges.push(Decoration.replace({inclusive:false}).range(line.contentFrom, line.contentTo));
        ranges.push(Decoration.widget({widget:new SourceInline(line,
            state.doc.sliceString(line.contentFrom, line.contentTo), app), side:1}).range(line.contentTo));
    }
    return Decoration.set(ranges, true);
}

function inlineSizing() {
    return ViewPlugin.fromClass(class {
        constructor(view) {
            this.view = view;
            this.disposed = false;
            this.lastWidth = view.scrollDOM.clientWidth;
            const Resize = view.dom.ownerDocument.defaultView.ResizeObserver;
            if (Resize) {
                this.resizeObserver = new Resize(() => {
                    const width = view.scrollDOM.clientWidth;
                    if (Math.abs(width - this.lastWidth) < 0.5) return;
                    this.lastWidth = width;
                    this.queue();
                });
                this.resizeObserver.observe(view.scrollDOM);
            }
            this.queue();
        }
        update(update) {
            if (update.docChanged || update.selectionSet || update.viewportChanged || update.geometryChanged) this.queue();
        }
        queue() {
            this.view.requestMeasure({key:this,
                read:view => {
                    if (this.disposed) return [];
                    const win = view.dom.ownerDocument.defaultView;
                    return Array.from(view.dom.querySelectorAll(".quote-source-inline")).flatMap(element => {
                        const line = element.closest(".cm-line");
                        if (!line) return [];
                        const bounds = line.getBoundingClientRect();
                        if (bounds.width <= 0) return [];
                        const rightPadding = parseFloat(win.getComputedStyle(line).paddingRight) || 0;
                        const width = Math.max(1, bounds.right - rightPadding - element.getBoundingClientRect().left - 0.5);
                        return [{element, width}];
                    });
                },
                write:measurements => {
                    if (this.disposed) return;
                    let changed = false;
                    for (const {element, width} of measurements) {
                        if (element.style.width.endsWith("px") && Math.abs(parseFloat(element.style.width) - width) < 0.5) continue;
                        element.style.width = `${width}px`;
                        changed = true;
                    }
                    // Inline width may change the attribution's own wrapping.
                    // Let CM update its measured height; no source-file I/O,
                    // document scan, timer or global mutation observer is used.
                    if (changed) this.view.requestMeasure();
                },
            });
        }
        destroy() { this.disposed = true; this.resizeObserver?.disconnect(); }
    });
}
function createExtension(app) {
    const field = StateField.define({
        create(state) {
            const sources = live(state) ? sourceRecords(state) : [];
            const selected = selectedSources(state, sources);
            return {sources, active:[...selected].join(","), decorations:decorations(state, sources, selected, app)};
        },
        update(value, tr) {
            if (!live(tr.state)) return {sources:[], active:"", decorations:Decoration.none};
            const sources = !live(tr.startState) ? sourceRecords(tr.state)
                : tr.docChanged ? changedSources(value.sources, tr) : value.sources;
            const selected = selectedSources(tr.state, sources), active = [...selected].join(",");
            if (!tr.docChanged && active === value.active && live(tr.startState)) return value;
            return {sources, active, decorations:decorations(tr.state, sources, selected, app)};
        },
        provide:field => Prec.highest(EditorView.decorations.from(field, value => value.decorations)),
    });
    return [field, inlineSizing(), EditorView.baseTheme({
        // CM's style-mod keeps mounted base themes after plugin reconfiguration.
        // Neutralize only our obsolete marker if a recycled DOM row retains it.
        // New decorations never attach this class to any line.
        ".cm-line.quote-source-line": {textAlign:"inherit"},
        ".quote-source-inline": {display:"inline-block", boxSizing:"border-box", textAlign:"right", textIndent:"0", verticalAlign:"top", whiteSpace:"normal", overflowWrap:"anywhere"},
        ".quote-source-inline .quote-source-text": {opacity:".78", fontStyle:"italic", transition:"none"},
    })];
}
module.exports = {createExtension};
