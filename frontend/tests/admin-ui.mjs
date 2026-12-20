// Browser-only fixtures: no credentials, DB writes or mail delivery.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const catalog = {
    categories: [
      { id: 1, name: '동물' },
      { id: 2, name: '기타' },
    ],
    products: [{ id: 1, name: '고양이', categoryId: 1, status: 'ACTIVE', series: '', version: 1 }],
    skus: [{ id: 1, productId: 1, label: '치즈', code: 'CAT-1', stock: 2, price: 5000 }],
  };
  const order = {
    number: 'a'.repeat(32),
    buyer: '테스트',
    status: 'EXPIRED',
    total: 6000,
    created: '2026-12-01T00:00:00Z',
    expires: '2026-12-01T00:15:00Z',
  };
  const fixtures = {
    '/api/admin/orders': [order],
    ['/api/admin/orders/' + order.number]: {
      order,
      delivery: { subtotal: 3000, shipping: 3000, recipient: '테스트', street: '서울' },
      items: [{ sku: 1, name: '고양이', quantity: 1, price: 3000, label: '치즈' }],
    },
    '/api/auth/session': { user: { role: 'ADMIN', nickname: '관리자', email: 'admin@example.org' } },
    '/api/admin/catalog': catalog,
    '/api/admin/dashboard': { members: 1 },
    '/api/admin/display': { banner: { title: '배너', subtitle: '신상품', productId: null }, featured: [1] },
    '/api/admin/settings': { fee: 3000, freeFrom: 50000 },
    '/api/admin/audit': [],
    '/api/admin/inventory/1': [],
  };
  await page.route('**/api/**', (route) =>
    route.fulfill({ json: fixtures[new URL(route.request().url()).pathname] ?? {} }),
  );

  function contrast(element) {
    function luminance(rgb) {
      const channels = rgb
        .match(/[0-9.]+/g)
        .slice(0, 3)
        .map((value) => Number(value) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    }
    let surface = element;
    while (surface && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)')
      surface = surface.parentElement;
    const style = getComputedStyle(element);
    const bg = luminance(getComputedStyle(surface).backgroundColor);
    const fg = luminance(style.color);
    return {
      ratio: (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05),
      opacity: style.opacity,
      label: element.innerText,
    };
  }

  for (const width of [1360, 390]) {
    await page.setViewportSize({ width, height: 850 });
    for (const [path, ready] of [
      ['/admin', '.ms-metrics'],
      ['/admin/orders', '.order-row'],
      ['/admin/order?id=' + order.number, '.receipt'],
      ['/admin/products', '.product-row'],
      ['/admin/display', '.catalog form'],
      ['/admin/settings', '.catalog form'],
      ['/admin/categories', '.catalog form'],
      ['/admin/product?id=1', '.catalog form'],
      ['/admin/inventory', '.catalog summary'],
      ['/my/profile', '.ms-profile form'],
    ]) {
      await page.goto('http://127.0.0.1:3300' + path);
      await page.locator(ready).first().waitFor();
      if (path === '/admin/inventory' || path === '/my/profile')
        await page.locator('summary').first().click();
      if (width === 390 && path === '/admin') {
        await page.getByLabel('메뉴 열기').click();
        await page.locator('dialog[open]').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('dialog').waitFor({ state: 'hidden' });
      }
      const controls = page.locator('.ms-content :is(button,a.cta,a.ms-add):visible');
      assert.ok(await controls.count(), path);
      for (const control of await controls.all()) {
        const check = async (state) => {
          const { ratio, opacity, label } = await control.evaluate(contrast);
          assert.ok(
            ratio >= 4.5 && opacity === '1',
            width + ' ' + path + ' ' + label + ' ' + state + ' ' + ratio,
          );
        };
        await page.mouse.move(0, 0);
        await check('default');
        await control.hover();
        await check('hover');
        if (await control.isEnabled()) {
          await page.mouse.down();
          try {
            await check('pressed');
          } finally {
            await page.mouse.move(0, 0);
            await page.mouse.up();
          }
          await page.keyboard.press('Tab');
          await control.focus();
          assert.ok(
            await control.evaluate(
              (el) => el.matches(':focus-visible') && parseFloat(getComputedStyle(el).outlineWidth) >= 2,
            ),
            path + ' focus',
          );
          await check('focus');
          if (await control.evaluate((el) => el.tagName === 'BUTTON')) {
            await control.evaluate((el) => (el.disabled = true));
            await check('disabled');
            await control.evaluate((el) => (el.disabled = false));
          }
        }
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path);
      console.log(width, path, 'OK');
    }
  }
} finally {
  await browser.close();
}
