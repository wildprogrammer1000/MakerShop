// Launched by scripts/test-orders.sh with an isolated API and SMTP inbox.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const { TEST_API, TEST_MAIL } = process.env;
assert.ok(TEST_API && TEST_MAIL);
const browser = await chromium.launch({ channel: 'chrome' });
const base = 'http://127.0.0.1:3300';
async function code() {
  const { messages } = await (await fetch(TEST_MAIL + '/api/v1/messages')).json();
  const mail = await (await fetch(TEST_MAIL + '/api/v1/message/' + messages[0].ID)).json();
  return mail.Text.match(/[0-9]{8}/)[0];
}
try {
  for (const width of [390, 1360]) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
    page.setDefaultTimeout(8000);
    await page.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: TEST_API + url.pathname + url.search });
      await route.fulfill({ response });
    });
    const fill = async (values) => {
      for (const [name, value] of Object.entries(values))
        await page.locator('input[name="' + name + '"]').fill(value);
    };
    const button = (name) => page.getByRole('button', { name, exact: true }).click();
    const check = async (selector) => {
      await page.locator(selector).first().waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
      console.log(width, page.url().split('?')[0], 'OK');
    };
    const address = {
      recipient: '테스트',
      phone: '010-1234-5678',
      postcode: '12345',
      street: '테스트로 123',
      detail: '101호',
    };
    const email = 'test' + width + '@example.org';
    await page.goto(base + '/product?id=1');
    await button('바로 구매');
    await check('.receipt');
    await fill({ ...address, email, buyer: '구매자' });
    await button('주문하고 재고 예약하기');
    await page.waitForURL('**/order?id=*');
    await check('.receipt');
    const number = new URL(page.url()).searchParams.get('id');
    await page.context().clearCookies();
    await page.goto(base + '/guest-order');
    await fill({ number, email });
    await button('인증번호 받기');
    await check('input[name=code]');
    await fill({ code: await code() });
    await button('주문 조회');
    await page.waitForURL('**/order?id=*');
    await check('.receipt');
    const post = async (path, data) => {
      const { csrf } = await (await page.request.get(TEST_API + '/api/auth/session')).json();
      const res = await page.request.post(TEST_API + '/api/' + path, {
        headers: { 'X-CSRF-TOKEN': csrf },
        data,
      });
      assert.equal(res.status(), 200, await res.text());
    };
    const account = { email };
    await post('auth/signup/code', account);
    await post('auth/signup', {
      proof: { account, code: await code() },
      nickname: '테스트',
      terms: true,
      privacy: true,
      password: 'Test123!',
    });
    await page.goto(base + '/my/addresses');
    await fill(address);
    await button('배송지 저장');
    await check('.order-tag');
    await button('수정');
    await fill({ detail: '202호' });
    await button('배송지 저장');
    await page.getByText(/202호/).waitFor();
    await page.goto(base + '/product?id=1');
    await button('바로 구매');
    await check('.receipt');
    assert.equal(await page.locator('input[name=detail]').inputValue(), '202호');
    await button('주문하고 재고 예약하기');
    await page.waitForURL('**/order?id=*');
    await check('.receipt');
    await page.goto(base + '/my/orders');
    await check('.order-row');
    assert.equal(await page.locator('.order-row').count(), 1);
    await page.close();
  }
} finally {
  await browser.close();
}
