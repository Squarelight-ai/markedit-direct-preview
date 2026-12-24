import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const bundle = fs.readFileSync(
  new URL('../dist/markedit-direct-preview.js', import.meta.url),
  'utf8'
);

async function runMenuAction({ language, settings, rawSettings, childIndex }) {
  let menu;
  let alert;
  let writtenSettings;
  const MarkEdit = {
    getDirectoryPath: () => '/documents',
    listFiles: async () => ['markedit-preview.js'],
    getFileContent: async () => rawSettings ?? JSON.stringify(settings),
    createFile: async ({ string }) => {
      writtenSettings = JSON.parse(string);
      return true;
    },
    showAlert: async (options) => {
      alert = options;
      return 0;
    },
    addMainMenuItem: (item) => {
      menu = item;
    }
  };

  vm.runInNewContext(bundle, {
    navigator: { language },
    open: () => undefined,
    require: (id) => {
      assert.equal(id, 'markedit-api');
      return { MarkEdit };
    }
  });

  assert.ok(menu);
  menu.children[childIndex].action();
  for (let attempt = 0; attempt < 20 && alert === undefined; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.ok(alert);
  if (rawSettings === undefined) assert.ok(writtenSettings);
  return writtenSettings;
}

for (const [language, previousActionName, expectedActionName] of [
  ['zh-CN', 'Change Mode', '切换模式'],
  ['zh-TW', 'Change Mode', '切換模式'],
  ['en-US', '切换模式', 'Change Mode'],
  ['fr-FR', '切換模式', 'Change Mode']
]) {
  test(`Apply migrates ${previousActionName} for ${language}`, async () => {
    const written = await runMenuAction({
      language,
      childIndex: 0,
      settings: {
        'editor.customToolbarItems': [
          { title: 'Unrelated', icon: 'star', actionName: 'Other Action' },
          { title: 'Toggle Preview', icon: 'eye', actionName: previousActionName }
        ]
      }
    });

    assert.deepEqual(written['editor.customToolbarItems'], [
      { title: 'Unrelated', icon: 'star', actionName: 'Other Action' },
      { title: 'Toggle Preview', icon: 'eye', actionName: expectedActionName }
    ]);
    assert.deepEqual(written['extension.markeditPreview'].changeMode.modes, [
      'edit',
      'preview'
    ]);
  });
}

test('Apply removes duplicate localized toggle items', async () => {
  const written = await runMenuAction({
    language: 'zh-CN',
    childIndex: 0,
    settings: {
      'editor.customToolbarItems': [
        { title: 'Toggle Preview', icon: 'eye', actionName: 'Change Mode' },
        { title: 'Toggle Preview', icon: 'eye', actionName: '切换模式' }
      ]
    }
  });

  assert.deepEqual(written['editor.customToolbarItems'], [
    { title: 'Toggle Preview', icon: 'eye', actionName: '切换模式' }
  ]);
});

test('Revert removes every supported localized toggle item', async () => {
  const written = await runMenuAction({
    language: 'en-US',
    childIndex: 1,
    settings: {
      'editor.customToolbarItems': [
        { title: 'Toggle Preview', icon: 'eye', actionName: 'Change Mode' },
        { title: 'Toggle Preview', icon: 'eye', actionName: '切换模式' },
        { title: 'Toggle Preview', icon: 'eye', actionName: '切換模式' },
        { title: 'Unrelated', icon: 'star', actionName: 'Other Action' }
      ],
      'extension.markeditPreview': {
        changeMode: { modes: ['edit', 'preview'] }
      }
    }
  });

  assert.deepEqual(written['editor.customToolbarItems'], [
    { title: 'Unrelated', icon: 'star', actionName: 'Other Action' }
  ]);
  assert.equal(written['extension.markeditPreview'], undefined);
});

test('Apply keeps customized titles and icons and adds no second toggle', async () => {
  const written = await runMenuAction({
    language: 'zh-CN',
    childIndex: 0,
    settings: {
      'editor.customToolbarItems': [
        { title: '预览', icon: 'eye', actionName: 'Change Mode' },
        { title: 'Flip', icon: 'doc.richtext', actionName: 'Change Mode' }
      ]
    }
  });

  assert.deepEqual(written['editor.customToolbarItems'], [
    { title: '预览', icon: 'eye', actionName: '切换模式' },
    { title: 'Flip', icon: 'doc.richtext', actionName: '切换模式' }
  ]);
});

test('Apply does not add an eye item next to a custom-icon toggle', async () => {
  const items = [{ title: 'Flip', icon: 'doc.richtext', actionName: 'Change Mode' }];
  const written = await runMenuAction({
    language: 'en-US',
    childIndex: 0,
    settings: { 'editor.customToolbarItems': items }
  });

  assert.deepEqual(written['editor.customToolbarItems'], items);
});

for (const [name, childIndex] of [['Apply', 0], ['Revert', 1]]) {
  test(`${name} leaves an invalid settings.json untouched`, async () => {
    for (const rawSettings of ['{ "editor.fontSize": 15, }', '[]']) {
      const written = await runMenuAction({ language: 'en-US', childIndex, rawSettings });
      assert.equal(written, undefined);
    }
  });
}

test('Apply creates settings when the file is empty', async () => {
  const written = await runMenuAction({ language: 'en-US', childIndex: 0, rawSettings: '' });
  assert.deepEqual(written['editor.customToolbarItems'], [
    { title: 'Toggle Preview', icon: 'eye', actionName: 'Change Mode' }
  ]);
});
