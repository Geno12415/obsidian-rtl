# RTL Support Plus

A modified build of [esm7's RTL Support plugin](https://github.com/esm7/obsidian-rtl) for Obsidian.

The original plugin sets the direction of a whole note (LTR / RTL / Auto, remembered per note or taken from the front matter). This build keeps all of that and adds one feature: **every table gets its own direction, decided by its own text.**

- A table written mainly in Arabic is rendered right-to-left (columns flip, cells align to the right edge).
- A table written in English, or any table with no Arabic in it, is left exactly as it is.
- Nothing outside the tables changes: the note's own direction, headings, paragraphs and lists are untouched.
- It is automatic. There is nothing to turn on per note, and no syntax to add to your markdown.
- It works in Reading view and in Live Preview, on desktop and on mobile.

## What was changed in this build

- New `tables.ts` with the per-table direction detection.
- `main.ts` calls it from the markdown post-processor and from a workspace observer, so tables stay correct while you scroll, edit, switch notes or open embeds and canvas cards.
- Two new settings (see below), plus a small addition to `styles.css`.
- Plugin id is `rtl-support-plus`, so it installs as its own plugin, next to (not on top of) the original RTL Support.

## Installing on a phone, with BRAT

1. Install the **BRAT** plugin (Settings → Community plugins → Browse → "BRAT" → Install → Enable).
2. Open BRAT's settings → **Add Beta plugin**.
3. Enter this repository: `Geno12415/obsidian-rtl`.
4. BRAT installs it into `.obsidian/plugins/rtl-support-plus`.
5. Disable the original RTL Support, so only one RTL plugin is enabled. To keep your old settings, copy `data.json` from `.obsidian/plugins/obsidian-rtl` into `.obsidian/plugins/rtl-support-plus` before enabling this one.

To update later, use BRAT's "Check for updates" for this plugin.

## Settings

### Automatic direction for tables

On by default. Turns the whole table feature on or off. When it is off, tables behave exactly like they did in the original plugin.

### Arabic share for a table to count as Arabic

Default 50%. A table counts as Arabic when at least this share of its letters is Arabic script. Raise it if a table with a few Arabic words gets flipped when you did not want it; lower it if an Arabic table with a lot of English drug names or numbers is not being flipped.

The direction is decided from the whole table text, not from the first cell, so a table whose header is English but whose body is Arabic still counts as Arabic.

### The original settings

Everything from the original plugin is still here: default text direction, remember direction per file, set note title direction, YAML direction in preview, prevent raw YAML from being RTL, and the status bar item.

## Usage

When enabled, you get a "Switch Text Direction" command (Command Palette: "RTL"), which cycles LTR → RTL → Auto, and a status bar item that does the same when clicked.

The direction of a note can also come from its front matter:

```
---
direction: rtl
---
```

Valid values are `rtl`, `ltr` and `auto`. The front matter value overrides everything else, including the remembered per-file direction.

## Canvas support

Canvas cards of existing notes get the direction of the note. A card with no file always uses the default direction. Tables inside canvas cards get their own automatic direction like anywhere else.

## Credits and license

This plugin is [esm7's RTL Support](https://github.com/esm7/obsidian-rtl), released under the MIT license. All original code and its copyright notice are kept unchanged in `LICENSE` and in the source files. The table direction feature is an addition by [Geno12415](https://github.com/Geno12415).

If the original plugin is useful to you, the original author asks for support here: https://www.buymeacoffee.com/esm7

## Changelog

### 2.2.5

 - Settings show up in Obsidian's settings search (Obsidian 1.13 and newer), with the old settings page kept for older versions.
 - Styles for right-to-left tables no longer need `!important`, and the raw YAML rule no longer uses `:has`, which keeps typing fast in long notes.
 - Cleanups from Obsidian's automated review: no deprecated APIs, a committed lockfile for reproducible builds.

### 2.2.4

- Faster: while you type, only the table you are editing is re-checked, instead of every table in the workspace.
- Disabling the plugin now removes the table directions right away.
- Inline code and math inside right-to-left tables keep their own left-to-right direction.
- Fixed possible errors in hover previews, canvas cards and popout windows.
- Follows Obsidian's plugin guidelines (no console logging, settings headings, config folder, styles in CSS).
- Added automated tests; releases are now built and tested by GitHub Actions.

### 2.2.3

- Number-only cells keep the right-to-left order after the cursor leaves the cell, not only while editing it.

### 2.2.2

- Every cell of a right-to-left table is now written right-to-left and aligned right, including number-only cells and the cell you are editing in Live Preview.

### 2.2.1

- In a right-to-left table, a cell with only numbers and symbols (for example `# 2.`) is now written right-to-left and sits on the right edge, like the Arabic cells around it.

### 2.2.0

- New plugin id `rtl-support-plus` and name "RTL Support Plus", so it can be listed in Obsidian's community plugins next to the original. It no longer replaces RTL Support's folder.

### 2.1.0

- Added automatic per-table direction: a table written mainly in Arabic is rendered right-to-left, every other table is left as it is. Works in Reading view, Live Preview, embeds and canvas cards.
- Added two settings: the feature switch and the Arabic share threshold.
- Everything from RTL Support 2.0.1 is included unchanged.

### 2.0.1 (original plugin)

- Fixed https://github.com/esm7/obsidian-rtl/issues/85.
- Added an option to prevent raw YAML from being RTL.

See the [original changelog](https://github.com/esm7/obsidian-rtl#changelog) for older versions.
