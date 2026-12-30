import { expect, type Locator, type Page } from '@playwright/test';

export async function layoutAndFonts(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const result = await page.evaluate(() => {
    const elements = [...document.body.querySelectorAll<HTMLElement>('*')].filter(
      (element) =>
        element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
        [...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && /\p{Script=Han}/u.test(node.textContent ?? '')
        )
    );
    elements.forEach((element) => element.setAttribute('data-wenkai-probe', ''));
    return {
      width: innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      families: elements.map((element) => getComputedStyle(element).fontFamily),
      loaded: document.fonts.check('16px "LXGW WenKai"', '中文')
    };
  });
  expect(result.scrollWidth).toBeLessThanOrEqual(result.width);
  expect(result.families.length).toBeGreaterThan(5);
  expect(result.loaded).toBe(true);
  for (const family of result.families) {
    expect(family).toContain('LXGW WenKai');
    expect(family).not.toMatch(/Noto Sans|PingFang|Microsoft YaHei|Heiti/i);
  }
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeIds } = await cdp.send('DOM.querySelectorAll', {
      nodeId: root.nodeId,
      selector: '[data-wenkai-probe]'
    });
    for (const nodeId of nodeIds) {
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      expect(fonts.some((font) => font.isCustomFont && font.familyName.includes('LXGW WenKai'))).toBe(true);
      expect(fonts.some((font) => /Noto Sans|PingFang|Microsoft YaHei|Heiti/i.test(font.familyName))).toBe(false);
    }
  } finally {
    await cdp.detach();
  }
  return { width: result.width, scrollWidth: result.scrollWidth, chineseElements: result.families.length };
}

export async function accessiblePage(page: Page) {
  await expect(page.getByRole('main', { includeHidden: true })).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1, includeHidden: true })).toHaveCount(1);
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    const unnamed = nodes.filter(
      (node) =>
        !node.ignored &&
        ['button', 'link', 'textbox', 'searchbox', 'combobox', 'slider', 'checkbox', 'dialog'].includes(
          String(node.role?.value)
        ) &&
        !String(node.name?.value ?? '').trim()
    );
    expect(unnamed.map((node) => ({ role: node.role?.value, node: node.backendDOMNodeId }))).toEqual([]);
  } finally {
    await cdp.detach();
  }
  const invalid = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[tabindex]')]
      .filter((element) => element.tabIndex > 0)
      .map((element) => element.outerHTML)
  );
  expect(invalid).toEqual([]);
}

export async function tabOrder(page: Page) {
  const expected = await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    return [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]')]
      .filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.matches(':disabled') &&
          !element.closest('dialog:not([open]), [inert]') &&
          element.checkVisibility({ checkVisibilityCSS: true })
      )
      .map((element, index) => {
        element.dataset.tabProbe = String(index);
        return String(index);
      });
  });
  expect(expected.length).toBeGreaterThan(2);
  for (const probe of expected) {
    await page.keyboard.press('Tab');
    const focused = page.locator(`[data-tab-probe="${probe}"]`);
    await expect(focused).toBeFocused();
    const indicator = await focused.evaluate((element) => {
      const style = getComputedStyle(element);
      return style.outlineStyle !== 'none' || style.boxShadow !== 'none';
    });
    expect(indicator).toBe(true);
  }
}

export async function modalKeyboard(page: Page, dialog: Locator) {
  await expect(dialog).toBeVisible();
  expect(
    await dialog.evaluate((element) => element.contains(document.activeElement)),
    await page.evaluate(() => document.activeElement?.outerHTML)
  ).toBe(true);
  const count = await dialog
    .locator('a[href], button:enabled, input:enabled, select:enabled, textarea:enabled')
    .count();
  // Traverse past both boundaries, including reverse traversal, using the browser's real focus algorithm.
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let index = 0; index < count + 2; index++) {
      await page.keyboard.press(key);
      expect(
        await dialog.evaluate((element) => element.contains(document.activeElement)),
        await page.evaluate(() => document.activeElement?.outerHTML)
      ).toBe(true);
    }
  }
  await accessiblePage(page);
}

export async function loadLazyImages(page: Page, selector = 'main img') {
  const images = page.locator(selector);
  for (let index = 0; index < (await images.count()); index++) {
    const image = images.nth(index);
    if (!(await image.isVisible())) continue;
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        image.evaluate(
          (element) => (element as HTMLImageElement).complete && (element as HTMLImageElement).naturalWidth > 0
        )
      )
      .toBe(true);
  }
}
