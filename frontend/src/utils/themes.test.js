/* eslint-disable import/extensions -- Node's built-in test runner requires ESM extensions. */
import assert from 'node:assert/strict';
import test from 'node:test';
import changeTheme from './changeTheme.js';
import { themeDefinitions, getThemeDefinition } from './themes.js';

test('theme IDs are unique and have complete browser metadata', () => {
  assert.equal(new Set(themeDefinitions.map((theme) => theme.id)).size, themeDefinitions.length);
  themeDefinitions.forEach((theme) => {
    assert.ok(theme.name);
    assert.match(theme.themeColor, /^#[0-9a-f]{6}$/);
    assert.equal(typeof theme.isDark, 'boolean');
  });
});

test('every theme applies its class, browser color, favicon, and persistence', () => {
  const previousDocument = globalThis.document;
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const root = { className: '' };
  const link = { href: '' };
  const meta = {
    content: '',
    setAttribute(name, value) {
      this.content = value;
    },
  };
  const stored = {};
  globalThis.document = {
    documentElement: root,
    querySelector(selector) {
      return selector.includes('icon') ? link : meta;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: {
      setItem: (key, value) => {
        stored[key] = value;
      },
    },
  });

  try {
    themeDefinitions.forEach((theme) => {
      changeTheme(theme.id);
      assert.equal(root.className, theme.id);
      assert.equal(meta.content, theme.themeColor);
      assert.equal(link.href, theme.isDark ? '/favicon-dark.ico' : '/favicon.ico');
      assert.equal(stored.theme, theme.id);
    });
  } finally {
    globalThis.document = previousDocument;
    if (previousStorage) {
      Object.defineProperty(globalThis, 'localStorage', previousStorage);
    } else {
      delete globalThis.localStorage;
    }
  }
});

test('unknown themes safely fall back to the default dark theme', () => {
  assert.equal(getThemeDefinition('not-a-theme').id, 'dark');
});
