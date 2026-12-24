/**
 * MarkEdit Direct Preview
 * Copyright (c) 2026 Squarelight Inc.
 * MIT License
 *
 * A thin helper on top of MarkEdit-preview that standardizes the one-click
 * Edit ↔ Preview toggle UX. The actual preview rendering and mode switching
 * are implemented by MarkEdit-preview (https://github.com/MarkEdit-app/MarkEdit-preview).
 */

import { MarkEdit } from 'markedit-api';

const VERSION = '0.1.1';
const REPO_URL = 'https://github.com/Squarelight-ai/markedit-direct-preview';
const PREVIEW_SCRIPT_NAME = 'markedit-preview.js';
const SETTINGS_FILE = 'settings.json';
const CHANGE_MODE_ACTION_NAMES = ['Change Mode', '切换模式', '切換模式'] as const;

function changeModeActionName(): (typeof CHANGE_MODE_ACTION_NAMES)[number] {
  if (typeof navigator === 'undefined') return 'Change Mode';
  if (navigator.language === 'zh-CN') return '切换模式';
  if (navigator.language === 'zh-TW') return '切換模式';
  return 'Change Mode';
}

const STANDARD_TOOLBAR_ITEM = {
  title: 'Toggle Preview',
  icon: 'eye',
  actionName: changeModeActionName()
} as const;

const STANDARD_PREVIEW_MODES = ['edit', 'preview'] as const;

declare const open: ((url: string) => void) | undefined;

function openUrl(url: string): void {
  if (typeof open === 'function') open(url);
}

function documentsDir(): string {
  return MarkEdit.getDirectoryPath('documents');
}

async function isPreviewInstalled(): Promise<boolean> {
  const files = await MarkEdit.listFiles(`${documentsDir()}/scripts`);
  return Boolean(files?.includes(PREVIEW_SCRIPT_NAME));
}

// Returns undefined when settings.json exists but is not a valid JSON object,
// so that callers never overwrite a file they could not read.
async function readSettings(): Promise<Record<string, unknown> | undefined> {
  const content = await MarkEdit.getFileContent(`${documentsDir()}/${SETTINGS_FILE}`);
  if (!content?.trim()) return {};
  try {
    const parsed = JSON.parse(content);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

async function showInvalidSettingsAlert(): Promise<void> {
  await MarkEdit.showAlert({
    title: 'settings.json could not be read',
    message:
      'It is not valid JSON, so nothing was changed. ' +
      'Fix the syntax in settings.json, then try again.',
    buttons: ['OK']
  });
}

async function writeSettings(obj: Record<string, unknown>): Promise<boolean> {
  return MarkEdit.createFile({
    path: `${documentsDir()}/${SETTINGS_FILE}`,
    string: JSON.stringify(obj, null, 2),
    overwrites: true
  });
}

function hasChangeModeAction(item: unknown): item is Record<string, unknown> {
  if (typeof item !== 'object' || item === null) return false;
  const { actionName } = item as { actionName?: unknown };
  return CHANGE_MODE_ACTION_NAMES.some((name) => name === actionName);
}

function isToggleToolbarItem(item: unknown): item is Record<string, unknown> {
  return hasChangeModeAction(item) && item.icon === STANDARD_TOOLBAR_ITEM.icon;
}

async function applyStandardSetup(): Promise<void> {
  if (!(await isPreviewInstalled())) {
    await MarkEdit.showAlert({
      title: 'MarkEdit-preview is not installed',
      message:
        `This extension is a helper on top of MarkEdit-preview.\n\n` +
        `Please install "${PREVIEW_SCRIPT_NAME}" into the scripts folder first.\n` +
        `See: https://github.com/MarkEdit-app/MarkEdit-preview`,
      buttons: ['OK']
    });
    return;
  }

  const settings = await readSettings();
  if (!settings) {
    await showInvalidSettingsAlert();
    return;
  }

  const existingItems = Array.isArray(settings['editor.customToolbarItems'])
    ? (settings['editor.customToolbarItems'] as unknown[])
    : [];
  // Only actionName is migrated. MarkEdit identifies toolbar items by title, icon
  // and actionName, so resetting a customized title or icon would drop the button
  // from the user's toolbar.
  const items: unknown[] = [];
  let hasStandardItem = false;
  for (const item of existingItems) {
    if (!hasChangeModeAction(item)) {
      items.push(item);
      continue;
    }
    if (isToggleToolbarItem(item)) {
      if (hasStandardItem) continue;
      hasStandardItem = true;
    }
    items.push({ ...item, actionName: STANDARD_TOOLBAR_ITEM.actionName });
  }
  if (!items.some(hasChangeModeAction)) {
    items.unshift({ ...STANDARD_TOOLBAR_ITEM });
  }
  settings['editor.customToolbarItems'] = items;

  const existingPreview =
    (settings['extension.markeditPreview'] as Record<string, unknown> | undefined) ?? {};
  const existingChangeMode =
    (existingPreview['changeMode'] as Record<string, unknown> | undefined) ?? {};
  settings['extension.markeditPreview'] = {
    ...existingPreview,
    changeMode: {
      ...existingChangeMode,
      modes: [...STANDARD_PREVIEW_MODES]
    }
  };

  const ok = await writeSettings(settings);

  await MarkEdit.showAlert({
    title: ok ? 'One-click toggle setup applied' : 'Failed to write settings.json',
    message: ok
      ? 'Restart MarkEdit, then drag the "Toggle Preview" eye icon into the toolbar ' +
        'via "View → Customize Toolbar...".\n\n' +
        'After that, a single click on the eye icon will toggle Edit ↔ Preview ' +
        '(equivalent to ⇧⌘V).'
      : 'Settings file could not be written. Check file permissions in the ' +
        'MarkEdit container Documents folder.',
    buttons: ['OK']
  });
}

async function revertToggleSetup(): Promise<void> {
  const settings = await readSettings();
  if (!settings) {
    await showInvalidSettingsAlert();
    return;
  }

  const existingItems = Array.isArray(settings['editor.customToolbarItems'])
    ? (settings['editor.customToolbarItems'] as unknown[])
    : [];
  const filtered = existingItems.filter((item) => !isToggleToolbarItem(item));
  settings['editor.customToolbarItems'] = filtered;

  const previewSettings = settings['extension.markeditPreview'];
  if (typeof previewSettings === 'object' && previewSettings !== null) {
    const { changeMode: _omit, ...rest } = previewSettings as Record<string, unknown>;
    if (Object.keys(rest).length === 0) {
      delete settings['extension.markeditPreview'];
    } else {
      settings['extension.markeditPreview'] = rest;
    }
  }

  const ok = await writeSettings(settings);
  await MarkEdit.showAlert({
    title: ok ? 'Setup reverted' : 'Failed to write settings.json',
    message: ok
      ? 'The toolbar toggle item and changeMode override were removed. Restart MarkEdit to apply.'
      : 'Settings file could not be written.',
    buttons: ['OK']
  });
}

async function showAbout(): Promise<void> {
  const idx = await MarkEdit.showAlert({
    title: `MarkEdit Direct Preview v${VERSION}`,
    message:
      'A standardized one-click Edit ↔ Preview toggle for MarkEdit.\n' +
      'Built as a thin helper on top of MarkEdit-preview.\n\n' +
      'MIT © 2026 Squarelight Inc.',
    buttons: ['OK', 'Open Repository']
  });
  if (idx === 1) openUrl(REPO_URL);
}

MarkEdit.addMainMenuItem({
  title: 'Direct Preview',
  icon: 'eye.circle',
  children: [
    {
      title: 'Apply One-Click Toggle Setup…',
      action: () => {
        void applyStandardSetup();
      }
    },
    {
      title: 'Revert One-Click Toggle Setup…',
      action: () => {
        void revertToggleSetup();
      }
    },
    { separator: true },
    {
      title: 'About Direct Preview…',
      action: () => {
        void showAbout();
      }
    },
    {
      title: 'Open Repository (GitHub)',
      action: () => openUrl(REPO_URL)
    }
  ]
});
