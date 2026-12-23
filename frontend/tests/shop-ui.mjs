// Use a fresh guest session. Only its own cart changes; products, orders and stock are untouched.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const width of [1360, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, deviceScaleFactor: 0.7 });
    page.setDefaultTimeout(10000);
    const base = 'http://127.0.0.1:3300';
    const check = async () => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
      console.log(width, page.url(), 'OK');
    };
    const button = (name) => page.getByRole('button', { name, exact: true }).click();
    await page.goto(base);
    await page.locator('.shop-hero').waitFor();
    await check();
    if (process.env.SHOP_CAPTURE)
      await page.screenshot({ path: process.env.SHOP_CAPTURE + '/shop' + width + '.png', fullPage: true });
    const listing = await (await page.request.get(base + '/api/shop/products?available=true')).json();
    const item = listing.items[0];
    assert.ok(item, '등록된 재고가 있는 판매 상품이 필요합니다.');
    await page.locator('.shop-top').getByRole('link', { name: '전체 상품' }).click();
    await page.waitForURL(base + '/products');
    await page.getByRole('heading', { name: '전체 상품' }).waitFor();
    await page.locator('.shop-top').getByRole('link', { name: '검색' }).click();
    await page.getByLabel('상품명').fill(item.name);
    await button('검색');
    await page.locator('.shop-grid a').first().waitFor();
    await check();
    await page.goto(base + '/products?sort=cheap&available=true');
    await page.locator('.shop-grid a').first().waitFor();
    await check();
    await page.goto(base + '/product?id=' + item.id);
    await page.locator('.buy-actions').waitFor();
    await check();
    if (item.imageKey) {
      await page.waitForFunction(() => document.querySelector('.detail-art img')?.naturalWidth > 0);
      assert.equal(await page.locator('.detail-art img').getAttribute('src'),'https://storage.seungjuh.com/'+item.imageKey);
      await button('이미지 확대');
      await page.keyboard.press('Escape');
    }
    await button('바로 구매');
    await page.locator('.receipt').waitFor();
    await check();
    await page.goBack();
    await page.locator('.buy-actions').waitFor();
    assert.equal((await (await page.request.get(base + '/api/cart')).json()).items.length, 0);
    await button('장바구니 담기');
    const badges = page.locator('.cart-badge:visible');
    await badges.first().waitFor();
    assert.deepEqual(await badges.allTextContents(), width === 390 ? ['1', '1'] : ['1']);
    await page.locator('.shop-top').getByRole('link', { name: '장바구니 상품 1개' }).click();
    await page.locator('.cart-line').waitFor();
    const thumb = page.locator('.cart-line .cart-thumb');
    assert.equal(await thumb.getAttribute('href'), '/product?id=' + item.id);
    if (item.imageKey) {
      await page.waitForFunction(() => document.querySelector('.cart-thumb img')?.naturalWidth > 0);
      assert.equal(await thumb.locator('img').getAttribute('src'),'https://storage.seungjuh.com/'+item.imageKey);
    } else {
      await thumb.locator('svg').waitFor();
    }
    await check();
    await page.getByLabel('전체 선택').uncheck();
    assert.ok(await page.locator('.shop-total button').isDisabled());
    await page.getByLabel('전체 선택').check();
    await page.locator('.shop-total button').click();
    await page.locator('.receipt').waitFor();
    await check();
    await page.goBack();
    await page.locator('.cart-line').waitFor();
    await button('삭제');
    await page.locator('.shop-empty').waitFor();
    assert.equal(await badges.count(), 0);
    await page.close();
  }
} finally {
  await browser.close();
}
