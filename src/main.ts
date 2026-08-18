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

const VERSION = '0.1.0';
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

async function readSettings(): Promise<Record<string, unknown>> {
  const content = await MarkEdit.getFileContent(`${documentsDir()}/${SETTINGS_FILE}`);
  if (!content) return {};
  try {
    const parsed = JSON.parse(content);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

async function writeSettings(obj: Record<string, unknown>): Promise<boolean> {
  return MarkEdit.createFile({
    path: `${documentsDir()}/${SETTINGS_FILE}`,
    string: JSON.stringify(obj, null, 2),
    overwrites: true
  });
}

function isToggleToolbarItem(item: unknown): item is Record<string, unknown> {
  if (typeof item !== 'object' || item === null) return false;
  const toolbarItem = item as { actionName?: unknown; icon?: unknown };
  return (
    toolbarItem.icon === 'eye' &&
    CHANGE_MODE_ACTION_NAMES.some((name) => name === toolbarItem.actionName)
  );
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

  const existingItems = Array.isArray(settings['editor.customToolbarItems'])
    ? (settings['editor.customToolbarItems'] as unknown[])
    : [];
  const items: unknown[] = [];
  let hasToggleToolbarItem = false;
  for (const item of existingItems) {
    if (isToggleToolbarItem(item)) {
      if (!hasToggleToolbarItem) {
        items.push({ ...item, ...STANDARD_TOOLBAR_ITEM });
        hasToggleToolbarItem = true;
      }
    } else {
      items.push(item);
    }
  }
  if (!hasToggleToolbarItem) {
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
