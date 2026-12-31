/* eslint-disable import/extensions -- Node's built-in test runner requires ESM extensions. */
import assert from 'node:assert/strict';
import test from 'node:test';
import adjustTooltip from './adjustTooltip.js';

function checkViewportClamp({ viewportWidth, scrollX, tipWidth, cellX }) {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  globalThis.window = { scrollX };
  globalThis.document = { documentElement: { clientWidth: viewportWidth } };

  try {
    const tooltip = {
      style: {},
      getBoundingClientRect: () => ({ width: tipWidth }),
    };
    adjustTooltip(tooltip, { x: cellX, width: 20 }, { x: 0, width: viewportWidth });
    const left = Number.parseFloat(tooltip.style.left);
    assert.ok(left >= scrollX + 10, `left ${left} escaped the viewport`);
    assert.ok(
      left + tipWidth <= scrollX + viewportWidth - 10,
      `right edge ${left + tipWidth} escaped the viewport`,
    );
  } finally {
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
  }
}

test('tooltip stays inside a narrow phone viewport near both edges', () => {
  checkViewportClamp({ viewportWidth: 320, scrollX: 0, tipWidth: 280, cellX: 0 });
  checkViewportClamp({ viewportWidth: 320, scrollX: 0, tipWidth: 280, cellX: 300 });
});

test('tooltip remains clamped on landscape and horizontally scrolled pages', () => {
  checkViewportClamp({ viewportWidth: 568, scrollX: 0, tipWidth: 400, cellX: 520 });
  checkViewportClamp({ viewportWidth: 360, scrollX: 100, tipWidth: 300, cellX: 500 });
});

test('tooltip still fits large desktop viewports', () => {
  checkViewportClamp({ viewportWidth: 1920, scrollX: 0, tipWidth: 480, cellX: 1500 });
});
