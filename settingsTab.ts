import { App, PluginSettingTab, Setting, SettingDefinitionItem } from 'obsidian';
import { Direction } from 'direction.util';
import RtlPlugin from 'main';

export type Settings = {
	fileDirections: { [path: string]: Direction };
	defaultDirection: Direction;
	rememberPerFile: boolean;
	setNoteTitleDirection: boolean;
	setYamlDirection: boolean;
	preventRTLFrontmatter: boolean; // Frontmatter == Raw YAML
	statusBar: boolean;
	tableDirection: boolean;
	tableArabicRatio: number;
};

export const DEFAULT_SETTINGS: Settings = {
	fileDirections: {},
	defaultDirection: 'auto',
	rememberPerFile: true,
	setNoteTitleDirection: true,
	setYamlDirection: false,
	preventRTLFrontmatter: false,
	statusBar: true,
	tableDirection: true,
	tableArabicRatio: 0.5
};

export class RtlSettingsTab extends PluginSettingTab {
	settings: Settings;
	plugin: RtlPlugin;

	constructor(app: App, plugin: RtlPlugin) {
		super(app, plugin);
		this.plugin = plugin;
		this.settings = plugin.settings;
	}

	// Obsidian 1.13+ renders the tab from these definitions (and indexes them for settings search).
	// display() below stays as the fallback for older Obsidian versions.
	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: 'group',
				heading: 'Text direction',
				items: [
					{ name: 'Remember text direction per file', desc: 'Store and remember the text direction used for each file individually.', control: { type: 'toggle', key: 'rememberPerFile', defaultValue: true } },
					{ name: 'Default text direction', desc: 'What should be the default text direction in Obsidian?', control: { type: 'dropdown', key: 'defaultDirection', options: { ltr: 'LTR', rtl: 'RTL', auto: 'Auto' }, defaultValue: 'auto' } },
					{ name: 'Set note title direction', desc: 'In RTL notes, also set the direction of the note title.', control: { type: 'toggle', key: 'setNoteTitleDirection', defaultValue: true } },
					{ name: 'Set YAML direction in Preview', desc: 'For RTL notes, preview YAML blocks as RTL. (When turning off, restart of Obsidian is required.)', control: { type: 'toggle', key: 'setYamlDirection', defaultValue: false } },
					{ name: 'Prevent raw YAML (Frontmatter) to be RTL-directioned in Editor', desc: 'Raw YAML will always be LTR-directioned whatever the direction is. (Restart required after changing.)', control: { type: 'toggle', key: 'preventRTLFrontmatter', defaultValue: false } },
				],
			},
			{
				type: 'group',
				heading: 'Tables',
				items: [
					{ name: 'Automatic direction for tables', desc: 'Give every table its own direction, decided by its own text: a table written mainly in Arabic is set right-to-left, any other table is left as it is. Works in Reading view and in Live Preview, and never changes the direction of the note itself.', control: { type: 'toggle', key: 'tableDirection', defaultValue: true } },
					{ name: 'Arabic share for a table to count as Arabic', desc: 'How much of the table text has to be Arabic before the table is turned right-to-left. 50% means "most of the text is Arabic".', control: { type: 'slider', key: 'tableArabicRatio', min: 0.1, max: 1, step: 0.05, defaultValue: 0.5, displayFormat: (v: number) => `${Math.round(v * 100)}%` } },
					{ name: 'Show status bar item', desc: 'Show a clickable status bar item showing the current direction.', control: { type: 'toggle', key: 'statusBar', defaultValue: true } },
				],
			},
		];
	}

	getControlValue(key: string): unknown {
		return (this.settings as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		(this.settings as unknown as Record<string, unknown>)[key] = value;
		if (key === 'defaultDirection') {
			// Private API, kept from the original plugin; guarded so a future Obsidian change cannot break the setting.
			const vault = this.app.vault as unknown as { setConfig?: (key: string, value: unknown) => void };
			vault.setConfig?.('rightToLeft', value == 'rtl');
		}
		await this.plugin.saveSettings();
		if (key === 'tableDirection' || key === 'tableArabicRatio') this.plugin.refreshTableDirections();
		else this.plugin.adjustDirectionToActiveView();
	}

	display(): void {
		const {containerEl} = this;

		containerEl.empty();

		new Setting(containerEl).setName('Text direction').setHeading();

		new Setting(containerEl)
			.setName('Remember text direction per file')
			.setDesc('Store and remember the text direction used for each file individually.')
			.addToggle(toggle => toggle.setValue(this.settings.rememberPerFile)
					   .onChange((value) => {
						   this.settings.rememberPerFile = value;
						   void this.plugin.saveSettings();
						   this.plugin.adjustDirectionToActiveView();
					   }));

		new Setting(containerEl)
			.setName('Default text direction')
			.setDesc('What should be the default text direction in Obsidian?')
			.addDropdown(dropdown => dropdown
						 .addOption('ltr', 'LTR')
						 .addOption('rtl', 'RTL')
						 .addOption('auto', 'Auto')
						 .setValue(this.settings.defaultDirection)
						 .onChange((value) => {
							 this.settings.defaultDirection = value as Direction;
							 // Private API, kept from the original plugin; guarded so a future Obsidian change cannot break the setting.
							 const vault = this.app.vault as unknown as { setConfig?: (key: string, value: unknown) => void };
							 vault.setConfig?.('rightToLeft', value == 'rtl');
							 void this.plugin.saveSettings();
							 this.plugin.adjustDirectionToActiveView();
						 }));

		new Setting(containerEl)
			.setName('Set note title direction')
			.setDesc('In RTL notes, also set the direction of the note title.')
			.addToggle(toggle => toggle.setValue(this.settings.setNoteTitleDirection)
						 .onChange((value) => {
							 this.settings.setNoteTitleDirection = value;
							 void this.plugin.saveSettings();
							 this.plugin.adjustDirectionToActiveView();
						 }));

		new Setting(containerEl)
			.setName('Set YAML direction in Preview')
			.setDesc('For RTL notes, preview YAML blocks as RTL. (When turning off, restart of Obsidian is required.)')
			.addToggle(toggle => toggle.setValue(this.settings.setYamlDirection ?? false)
						 .onChange((value) => {
							 this.settings.setYamlDirection = value;
							 void this.plugin.saveSettings();
							 this.plugin.adjustDirectionToActiveView();
						 }));

		new Setting(containerEl)
			.setName('Prevent raw YAML (Frontmatter) to be RTL-directioned in Editor')
			.setDesc('Raw YAML will always be LTR-directioned whatever the direction is. (Restart required after changing.)')
			.addToggle(toggle => toggle.setValue(this.settings.preventRTLFrontmatter ?? false)
						.onChange((value) => {
							this.settings.preventRTLFrontmatter = value;
							void this.plugin.saveSettings();
							this.plugin.adjustDirectionToActiveView();
						}));

		new Setting(containerEl).setName('Tables').setHeading();

		new Setting(containerEl)
			.setName('Automatic direction for tables')
			.setDesc('Give every table its own direction, decided by its own text: a table written mainly in Arabic is set right-to-left, any other table is left as it is. Works in Reading view and in Live Preview, and never changes the direction of the note itself.')
			.addToggle(toggle => toggle.setValue(this.settings.tableDirection ?? true)
				.onChange((value) => {
					this.settings.tableDirection = value;
					void this.plugin.saveSettings();
					this.plugin.refreshTableDirections();
				}));

		new Setting(containerEl)
			.setName('Arabic share for a table to count as Arabic')
			.setDesc('How much of the table text has to be Arabic before the table is turned right-to-left. 50% means "most of the text is Arabic".')
			.addSlider(slider => slider
				.setLimits(0.1, 1, 0.05)
				.setValue(this.settings.tableArabicRatio ?? 0.5)
				.onChange((value) => {
					this.settings.tableArabicRatio = value;
					void this.plugin.saveSettings();
					this.plugin.refreshTableDirections();
				}));

		new Setting(containerEl)
			.setName('Show status bar item')
			.setDesc('Show a clickable status bar item showing the current direction.')
			.addToggle(toggle => toggle.setValue(this.settings.statusBar ?? true)
				.onChange((value) => {
					this.settings.statusBar = value;
					void this.plugin.saveSettings();
					this.plugin.adjustDirectionToActiveView();
				}));
	}
}
