import { MarkdownFileInfo, Notice, MarkdownView, Plugin, TFile, TAbstractFile, getIcon, Editor } from 'obsidian';
import { getEditorPlugin, EditorPlugin } from './EditorPlugin';
import { autoDirectionPostProcessor } from './MarkdownPostProcessor';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { Prec } from "@codemirror/state";
import { Direction, LTR_CLASS, RTL_CLASS, AUTO_CLASS } from 'direction.util';
import { Settings, DEFAULT_SETTINGS, RtlSettingsTab } from 'settingsTab';
import { applyTableDirections, clearTableDirections, registerTableDirection, TableDirectionOptions, DEFAULT_TABLE_DIRECTION_OPTIONS } from './tables';

// Cross-window element checks (popout windows have their own HTMLElement constructors),
// without the Element.instanceOf helper that is deprecated since Obsidian 1.16.
function isHTMLElement(el: unknown): el is HTMLElement {
	return !!el && typeof el === 'object' && (el as Node).nodeType === 1 && 'style' in el;
}
function isDivElement(el: unknown): el is HTMLDivElement {
	return isHTMLElement(el) && el.tagName === 'DIV';
}


// Private API: the CodeMirror EditorView behind an Obsidian Editor.
function cmOf(editor: Editor | null | undefined): EditorView | undefined {
	return (editor as unknown as { cm?: EditorView } | null | undefined)?.cm;
}

export default class RtlPlugin extends Plugin {
	public settings: Settings = null;
	private statusBarItem: HTMLElement = null;
	private statusBarText: HTMLElement = null;
	private editorPlugin: ViewPlugin<EditorPlugin>;

	async onload() {
		this.addCommand({
			id: 'switch-text-direction',
			name: 'Switch Text Direction (LTR->RTL->auto)',
			icon: 'arrow-left-right',
			callback: () => {
				const view = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (!view || !view?.editor)
					return;
				this.switchDocumentDirection(view.editor, view);
			}
		});

		await this.convertLegacySettings();
		await this.loadSettings();

		this.editorPlugin = getEditorPlugin(this);
		// It's important to use Prec.lowest here, so our editor extension is called after Obsidian's CodeMirror
		// extensions and can override the direction that they set.
		this.registerEditorExtension(Prec.lowest(this.editorPlugin));
		this.registerMarkdownPostProcessor((el, ctx) => {
			autoDirectionPostProcessor(el, ctx, (path, markdownPreviewElement) => this.setPreviewDirectionByFileSettings(path, markdownPreviewElement));
			// Give each table in the rendered content its own direction, according to its own text.
			applyTableDirections(el, this.tableDirectionOptions());
		});

		// Keep the table directions up to date in Reading view, Live Preview, embeds and canvas cards.
		registerTableDirection(this, () => this.tableDirectionOptions());

		this.addSettingTab(new RtlSettingsTab(this.app, this));

		this.registerEvent(this.app.vault.on('delete', (file: TAbstractFile) => {
			if (file && file.path && file.path in this.settings.fileDirections) {
				delete this.settings.fileDirections[file.path];
				void this.saveSettings();
			}
		}));

		this.registerEvent(this.app.vault.on('rename', (file: TAbstractFile, oldPath: string) => {
			if (file && file.path && oldPath in this.settings.fileDirections) {
				this.settings.fileDirections[file.path] = this.settings.fileDirections[oldPath];
				delete this.settings.fileDirections[oldPath];
				void this.saveSettings();
			}
		}));

		this.statusBarItem = this.addStatusBarItem();
		const languageIcon = getIcon('arrow-left-right');
		this.statusBarItem.appendChild(languageIcon);
		this.statusBarText = this.statusBarItem.createSpan({ cls: 'rtl-support-plus-status-text' });
		this.statusBarItem.title = 'Text direction';
		this.statusBarItem.addClass('mod-clickable');
		this.registerDomEvent(this.statusBarItem, 'click', () => {
			const view = this.app.workspace.getActiveViewOfType(MarkdownView);
			if (!view || !view?.editor)
				return;
			this.switchDocumentDirection(view.editor, view);
		});

		// Because the indicator button won't show properly the direction text when startup
		// or when changing between file, we need to register "file-open" view and
		// set the callback to update the direction text.
		this.registerEvent(this.app.workspace.on("active-leaf-change", leaf => {
			const view = leaf?.view;
			if (view instanceof MarkdownView && view.file) {
				this.updateStatusBar(view);
			}
		}));
	}

	onunload() {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (view && view?.editor) {
			const editorView = cmOf(view.editor);
			if (editorView)
				this.adjustEditorPlugin(editorView, 'auto');
		}
		// Leave every table as Obsidian rendered it, without waiting for the note to be reopened.
		clearTableDirections(this.app.workspace.containerEl);
	}

	adjustDirectionToActiveView() {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view)
			return;
		this.adjustDirectionToView(view);
	}

	// Adjust the direction of a given MarkdownView (editor, Reading view, title etc), optionally
	// using the given editorPlugin in the case this is called from within it.
	adjustDirectionToView(view: MarkdownView, editorPlugin?: EditorPlugin) {
		if (!view)
			return;
		const file = view?.file;
		const editor = view?.editor;
		const editorView = cmOf(editor);
		if (file && file.path && editorView) {
			const [requiredDirection, _usedDefault] = this.getRequiredFileDirection(file);
			this.setMarkdownViewDirection(view, editor, editorView, requiredDirection, editorPlugin);
		}
	}

	// Get the direction setup for this file, or the default direction.
	// The 2nd return value denotes whether it was the default direction that was used.
	getRequiredFileDirection(file: TAbstractFile | null): [Direction, boolean] {
		// No file, or something that is not a note (a folder): use the default direction.
		if (!file || !(file instanceof TFile))
			return [this.settings.defaultDirection, true];
		let requiredDirection: Direction = this.settings.defaultDirection;
		const frontMatterDirection = this.getFrontMatterDirection(file);
		// This is true when the file doesn't specify a direction and we used the default value from
		// the settings
		let usedDefault = false;
		if (frontMatterDirection) {
			if (frontMatterDirection == 'rtl' || frontMatterDirection == 'ltr' || frontMatterDirection == 'auto')
				requiredDirection = frontMatterDirection;
			else
				usedDefault = true;
		}
		else if (this.settings.rememberPerFile && file.path in this.settings.fileDirections) {
			// If the user wants to remember the direction per file, and we have a direction set for this file -- use it
			requiredDirection = this.settings.fileDirections[file.path];
		} else {
			// Use the default direction
			requiredDirection = this.settings.defaultDirection;
			usedDefault = true;
		}
		return [requiredDirection, usedDefault];
	}

	// The options of the automatic table direction, as currently set by the user.
	tableDirectionOptions(): TableDirectionOptions {
		return {
			enabled: this.settings?.tableDirection ?? DEFAULT_TABLE_DIRECTION_OPTIONS.enabled,
			arabicRatio: this.settings?.tableArabicRatio ?? DEFAULT_TABLE_DIRECTION_OPTIONS.arabicRatio,
		};
	}

	// Re-apply the automatic table direction to everything that is currently open. Called when the
	// table settings change.
	refreshTableDirections() {
		applyTableDirections(this.app.workspace.containerEl, this.tableDirectionOptions());
	}

	async saveSettings() {
        await this.saveData(this.settings);
	}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<Settings> | null
		);
	}

	async convertLegacySettings() {
		const legacySettingsPath = `${this.app.vault.configDir}/rtl.json`;
		try {
			if (await this.app.vault.adapter.exists(legacySettingsPath)) {
				const legacyContent = await this.app.vault.adapter.read(legacySettingsPath);
				if (legacyContent) {
					this.settings = Object.assign({}, DEFAULT_SETTINGS, JSON.parse(legacyContent) as Partial<Settings>);
					await this.saveSettings();
				}
				await this.app.vault.adapter.remove(legacySettingsPath);
				new Notice('RTL Support Plus: legacy settings were converted to the new format');
			}
		} catch (error) {
			console.error('RTL Support Plus: could not convert legacy settings', error);
		}
	}

	// Update the direction status bar item according to the given view or the active view
	updateStatusBar(view?: MarkdownView) {
		let hide = true;
		let usedDefault = false;
		if (!view) view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (view && view?.editor) {
			const direction = this.getDocumentDirection(view.editor, view);
			// If the file is using the settings default direction (i.e. there is no special setting for that
			// file), we want this to be shown to the user
			if (view.file && view.file.path)
				[, usedDefault] = this.getRequiredFileDirection(view.file);
			if (this.settings.statusBar) {
				let directionString = direction === 'auto' ? 'auto' : (direction === 'ltr' ? 'LTR' : 'RTL');
				let statusString = '';
				if (usedDefault)
					statusString = `Default (${direction})`;
				else {
					if (direction === 'auto')
						statusString = 'Auto';
					else
						statusString = directionString;
				}
				this.statusBarText.textContent = statusString;
				this.statusBarItem.toggleClass('rtl-support-plus-hidden', false);
				hide = false;
			}
		}
		if (hide)
			this.hideStatusBar();
	}

	hideStatusBar() {
		this.statusBarItem?.toggleClass('rtl-support-plus-hidden', true);
	}

	// Set the direction of an editor that's embedded in an iframe, e.g. an editor in a canvas card.
	// We update here only the editor direction and not Reading view, which is handled from a different path,
	// because there currently doesn't seem to be a reliable way to get from the EditorPlugin to
	// the markdown-preview-view container.
	handleIframeEditor(editorDiv: HTMLElement, editorView: EditorView, file: TFile | null, editorPlugin: EditorPlugin) {
		const isInIframe = editorDiv.closest('.mod-inside-iframe');
		if (isInIframe) {
			if (isDivElement(editorDiv)) {
				const [requiredDirection] = this.getRequiredFileDirection(file);
				this.adjustEditorPlugin(editorView, requiredDirection, editorPlugin);
				this.setDocumentDirectionForEditorDiv(editorDiv, requiredDirection);
			}
		}
	}

	// This is the main entry point for setting a Markdown view (the "regular" view of Obsidian), which can be either
	// an editor, or a Reading View, to an LTR/RTL/Auto direction.
	// It sets the editor, the Markdown Preview (reading/printing), the note title etc.
	setMarkdownViewDirection(view: MarkdownView, editor: Editor, editorView: EditorView, newDirection: Direction, editorPlugin?: EditorPlugin) {
		if (!view || !editor) {
			this.hideStatusBar();
			return;
		}

		// Adjust the note title
		let title = editorView.dom.querySelector('.inline-title');
		if (!title) {
			title = view.previewMode?.containerEl?.querySelector('.inline-title');
		}
		title?.setAttribute('dir', newDirection === 'auto' ? 'auto' : '');

		// Adjust the editor for the new direction using the EditorPlugin (either a given one or we find it from the editor)
		this.adjustEditorPlugin(editorView, newDirection, editorPlugin);

		// Adjust the editor for LTR/RTL, bypassing Obsidian's default behavior (auto direction) if needed.
		//
		const editorDivs = view.contentEl.getElementsByClassName('cm-editor');
		for (const editorDiv of editorDivs) {
			if (isDivElement(editorDiv))
				this.setDocumentDirectionForEditorDiv(editorDiv, newDirection);
		}

		// Adjust Markdown Preview / Reading Mode
		const markdownPreviews = view.contentEl.getElementsByClassName('markdown-preview-view');
		for (const preview of markdownPreviews) {
			if (isDivElement(preview))
				this.setDocumentDirectionForReadingDiv(preview, newDirection);
		}

		// --- General global fixes ---

		if (this.settings.setNoteTitleDirection) {
			// Hover popovers and some embeds have no view header: skip quietly there.
			const header = view.containerEl.parentElement?.getElementsByClassName('view-header-title-container')[0];
			if (isHTMLElement(header))
				header.setCssProps({ direction: newDirection });
		}

		editor.refresh();
	}

	// Adjust the given EditorView for Auto direction.
	// This both sets Auto direction when needed and turns it off if the direction was changed to LTR/RTL (and
	// then the constant LTR/RTL is handled in setDocumentDirectionForEditorDiv).
	// There's a gentle point here: we get here both from applying a change from a command (switch a document direction)
	// and also from the constructor of EditorPlugin when a new editor is created. In the latter case we must
	// use the instance we were given and *not dispatch* an update, which cannot be done from inside the constructor
	// of the editor plugin.
	adjustEditorPlugin(editorView: EditorView, newDirection: Direction, editorPlugin?: EditorPlugin) {
		let dispatchUpdate = false;
		if (!editorPlugin) {
			editorPlugin = editorView.plugin(this.editorPlugin);
			dispatchUpdate = true;
		}
		if (editorPlugin) {
			editorPlugin.setDirection(newDirection, editorView);
			// If we're not inside the context of a specific EditorPlugin, we need to dispatch an update
			// so the editor is refreshed
			if (dispatchUpdate)
				editorView.dispatch();
		}

		// Private API: the nested EditorView of the table cell being edited, if any.
		const editor = this.app.workspace.activeEditor?.editor as unknown as { activeCM?: EditorView; inTableCell?: boolean } | undefined;
		const activeEditorView = editor?.activeCM;
		if (activeEditorView && editor?.inTableCell) {
			const tableCellEditorPlugin = activeEditorView.plugin(this.editorPlugin);
			if (tableCellEditorPlugin) {
				tableCellEditorPlugin.setDirection(newDirection, activeEditorView);
				activeEditorView.dispatch();
			}
		}
	}

	// Set a constant LTR/RTL direction for an editor if required, bypassing Obsidian's default auto direction.
	// This is done both using a direction style for the editor div and by adding an is-ltr/is-rtl class to the
	// editor div, which is used by some extra CSS rules for various adjustments.
	// editorDiv is the element with the cm-editor class.
	setDocumentDirectionForEditorDiv(editorDiv: HTMLDivElement, newDirection: Direction) {
		editorDiv.setCssProps({ direction: newDirection === 'auto' ? '' : newDirection });
		if (editorDiv.parentElement)
			this.addDirectionClassToEl(editorDiv.parentElement, newDirection);
	}

	setDocumentDirectionForReadingDiv(readingDiv: HTMLDivElement, newDirection: Direction) {
		readingDiv.setCssProps({ direction: newDirection === 'auto' ? '' : newDirection });
		// Although Obsidian doesn't care about is-rtl in Markdown preview, we use it below for some more formatting
		this.addDirectionClassToEl(readingDiv, newDirection);
		readingDiv.classList.remove('rtl-yaml');
		if (newDirection !== 'auto' && this.settings.setYamlDirection)
			readingDiv.classList.add('rtl-yaml');
	}

	// This method checks what's the required file direction for the given path and assigns its direction
	// classes accordingly.
	// It is needed for canvas and exports, on which there is no other parent element that includes the 
	// global direction of the document, e.g. the 'is-auto' class.
	setPreviewDirectionByFileSettings(path: string, markdownPreviewElement: HTMLDivElement) {
		const file = this.app.vault.getAbstractFileByPath(path);
		const [requiredDirection] = this.getRequiredFileDirection(file);
		this.setDocumentDirectionForReadingDiv(markdownPreviewElement, requiredDirection);
	}

	addDirectionClassToEl(el: HTMLElement|HTMLDivElement, direction: Direction) {
		switch (direction) {
			case 'ltr':
				el.classList.remove(RTL_CLASS);
				el.classList.remove(AUTO_CLASS);
				el.classList.add(LTR_CLASS);
				break;
			case 'rtl':
				el.classList.remove(LTR_CLASS);
				el.classList.remove(AUTO_CLASS);
				el.classList.add(RTL_CLASS);
				break;
			default:
				el.classList.remove(LTR_CLASS);
				el.classList.remove(RTL_CLASS);
				el.classList.add(AUTO_CLASS);
		}
	}

	// This is used for the UI command that switches the active document's direction and cycles
	// between LTR/RTL/Auto.
	switchDocumentDirection(editor: Editor, view: MarkdownView | MarkdownFileInfo) {
		let newDirection = this.getDocumentDirection(editor, view);
		if (newDirection === null) {
			new Notice("RTL Support Plus can't set the direction of this document");
			return;
		}
		let displayName = '';
		switch (newDirection) {
			case 'ltr':
				newDirection = 'rtl';
				displayName = 'RTL';
				break;
			case 'rtl':
				newDirection = 'auto';
				displayName = 'Auto';
				break;
			case 'auto':
				newDirection = 'ltr';
				displayName = 'LTR';
				break;
		}

		if (view instanceof MarkdownView) {
			const editorView = cmOf(view.editor);
			this.setMarkdownViewDirection(view, editor, editorView, newDirection);
			if (this.settings.rememberPerFile && view.file && view.file.path) {
				this.settings.fileDirections[view.file.path] = newDirection;
				void this.saveSettings();
			}
			new Notice(`Document direction set to ${displayName}`, 2000);
			this.updateStatusBar();
		} else {
			const canvasView = this.getCanvasContext(view);
			if (canvasView) {
				if (view.file)
					new Notice('To change a canvas card direction, open the document separately and reload the canvas.');
				else
					new Notice("Can't change the direction of a card without a file.");
			}
		}
	}

	// Checks if the given ctx object represents a canvas container (has the canvas-node-content class),
	// and if so, returnes it as an HTMLElement
	getCanvasContext(ctx: MarkdownView | MarkdownFileInfo) {
		if (ctx instanceof MarkdownView)
			return null;
		const possibleCanvasContainer = (ctx as unknown as { containerEl?: HTMLElement })?.containerEl;
		if (possibleCanvasContainer && possibleCanvasContainer.hasClass('canvas-node-content'))
			return possibleCanvasContainer;
	}

	getDocumentDirection(_editor: Editor, ctx: MarkdownView | MarkdownFileInfo): Direction | null {
		// The element that is used for searching for the direction classes
		let refElement = null;
		if (ctx instanceof MarkdownView) {
			refElement = ctx.contentEl;
		} else {
			refElement = this.getCanvasContext(ctx);
		}
		if (refElement === null)
			return null;

		const rtlEditors = refElement.getElementsByClassName(RTL_CLASS),
			autoEditors = refElement.getElementsByClassName(AUTO_CLASS);
		if (rtlEditors.length > 0)
			return 'rtl';
		else if (autoEditors.length > 0)
			return 'auto';
		else
			return 'ltr';
	}

	getFrontMatterDirection(file: TFile) {
		const fileCache = this.app.metadataCache.getFileCache(file);
		const direction: unknown = fileCache?.frontmatter?.direction;
		return typeof direction === 'string' ? direction : undefined;
	}
}
