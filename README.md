# Quote Source Links

[中文说明](README.zh-CN.md) · [Install](#installation)

**Paste a quote. Keep the source.**

![Copy in one note, paste into a blockquote in another, then follow the link back.](docs/demo.gif)

Copy a sentence within this vault. In a second note, type `> ` (including the space), then paste. The plugin adds a wiki link to the source note. It does not identify arbitrary web sources. Undo the paste to remove both lines.

## Installation tip

Use only one automatic attribution plugin at a time to avoid processing the same paste twice.

## Features

- **Zero-scan direct attribution**: Copying text from any Markdown note (Reading View, Live Preview, Source Mode, split panes, or popout windows) records its source in memory. Pasting into a `>` blockquote inserts both the quote and the attribution line in a single undoable editor transaction without reading any files.
- **Standard Markdown output**: Writes a plain italic wiki link (`> *[[Source Note]]*`) so notes stay readable even if the plugin is disabled.
- **Disambiguated duplicate note names**: Uses Obsidian's `metadataCache` to verify link resolution and writes `[[Folder/Note|Note]]` when multiple notes share the same filename. Refuses to guess if a unique link cannot be confirmed.
- **Smart skip rules**:
  - Ignores normal prose, code fences, inline paste positions, images, and blockquotes that already have a source link or footnote.
  - Skips attribution when copying and pasting within the same note.
  - Avoids attribution chains when copying a quote that already has a source line.
  - Cleans excessive empty blockquote rows when pasting multi-paragraph quotes from web pages.
- **Optional fallback search**: Disabled by default. If you configure one or more fallback folders in settings or via command, pasting unattributed quotes (at least 20 non-whitespace characters) checks up to 24 recently modified notes (max 256 KB each) in those folders and prompts you to choose if multiple notes match.
- **Clean Live Preview & Reading View styling**: Right-aligns the attribution line without altering native blockquote borders or line alignment.

## Commands

- **Add source link to selected quote**: Look up and append a source link for the selected text at the end of a blockquote.
- **Toggle fallback search folder**: Add or remove a folder from the optional fallback search scope (parent folders include subfolders).
- **Disable fallback search**: Clear all configured fallback search folders.
- **Check status**: Show loaded version, stylesheet state, active view summary, and fallback folder count.

## Settings

Open **Settings → Quote Source Links** to:

- Add or remove optional fallback search folders.
- Disable fallback search and clear all configured folders.

## Installation

### Manual installation

If using the plugin ZIP from Releases, extract it into `.obsidian/plugins/` so the entry point is `quote-source-links/main.js`. Reload and enable the plugin. Alternatively, install individual files as follows.

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest release.
2. Copy them into `<your-vault>/.obsidian/plugins/quote-source-links/`.
3. Reload Obsidian and enable **Quote Source Links** under **Settings → Community plugins**.

### Build from source

No external build packages are required (Node.js 18+):

```bash
node build.cjs
node tests/run.cjs
```

## Reporting a problem

Open an issue with your OS, Obsidian and plugin versions, steps and expected result. Use a fictional note instead of private content.

## License

[MIT](LICENSE)
