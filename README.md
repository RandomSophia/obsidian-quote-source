# Quote Source Links

[中文说明](README.zh-CN.md) · [Installation](#installation)

Automatically append a wiki link to the source note when pasting text copied from one note into a blockquote (`> `) in another.

Useful for reading notes, research excerpts, and topic summaries where you want to keep quote attributions without typing `[[Source Note]]` every time.

![Copy in one note, paste into a blockquote in another, then click the link to jump back.](docs/demo.gif)

## Example

Copy a sentence from `Book Notes.md`, type `> ` in another note, and paste:

```markdown
> Good writing is clear thinking made visible.
> *[[Book Notes]]*
```

In Live Preview and Reading View, the attribution line is displayed right-aligned below the quote while remaining standard Markdown in the file.

## Features

- **Automatic vault attribution**: Copying text from Reading View, Live Preview, Source Mode, split panes, or popout windows records the source note in memory. Pasting into a `> ` blockquote appends the source link without scanning the vault.
- **Single-step undo**: The quote and source link are inserted in one editor transaction, so a single undo removes both.
- **Plain Markdown output**: Writes a standard italic wiki link (`> *[[Source Note]]*`). Notes remain readable and clickable if the plugin is disabled.
- **Scoped paste handling**: Leaves normal prose, code blocks, inline pastes, images, same-note pastes, and blockquotes that already contain a source link or footnote untouched. Multi-paragraph quotes pasted from web pages have extra empty quote lines collapsed.
- **Duplicate filename disambiguation**: Writes a path-qualified link (`[[Folder/Note|Note]]`) when multiple notes share the same name, and skips attribution if a unique target cannot be confirmed.
- **Attribution for existing quotes**: Run **Add source link to selected quote** to look up a source for selected blockquote text, or configure optional fallback search folders in settings.

## Quick start

1. Copy text from any note in your vault.
2. In another note, type `> ` (with a space) and paste.
3. Click the `[[Source Note]]` link to return to the original note.

## Commands & Settings

### Commands

- **Add source link to selected quote**: Look up and append a source link for the selected text at the end of a blockquote.
- **Toggle fallback search folder**: Add or remove a folder from the optional fallback search scope (subfolders included).
- **Disable fallback search**: Turn off fallback search and clear all configured folders.
- **Check status**: Show the plugin version, stylesheet status, active view summary, and fallback folder count.

### Settings

Open **Settings → Quote Source Links** to add or remove optional fallback search folders, or to disable fallback search.

## Notes

- **Vault notes only**: Links back to notes inside your Obsidian vault. It does not identify source URLs for external web pages.
- **Other attribution plugins**: Avoid running two automatic attribution plugins at the same time so the same paste is not processed twice.
- **Optional fallback search**: Disabled by default. When enabled, it only checks unattributed quotes of at least 20 non-whitespace characters, scans up to 24 recently modified notes (max 256 KB each) in the selected folders, and prompts you to pick if multiple notes match.

## Installation

### Manual installation

- **From ZIP**: Download `quote-source-links-<version>.zip` from [Releases](https://github.com/RandomSophia/obsidian-quote-source/releases), extract it into `<your-vault>/.obsidian/plugins/` so `quote-source-links/main.js` exists, then reload Obsidian and enable **Quote Source Links** in **Settings → Community plugins**.
- **Individual files**: Download `main.js`, `manifest.json`, and `styles.css` from the latest release and place them in `<your-vault>/.obsidian/plugins/quote-source-links/`.

### Build from source

Requires Node.js 18+ (no external packages needed):

```bash
node build.cjs
node tests/run.cjs
```

## Issues

Open an issue with your OS, Obsidian version, plugin version, steps to reproduce, and expected result. Use sample text instead of private notes.

## License

[MIT](LICENSE)
