// Launched by scripts/test-orders.sh with an isolated API and SMTP inbox.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const { TEST_API, TEST_MAIL } = process.env;
assert.ok(TEST_API && TEST_MAIL);
const browser = await chromium.launch({ channel: 'chrome' });
const base = 'http://127.0.0.1:3300';
async function code() {
  const { messages } = await (await fetch(TEST_MAIL + '/api/v1/messages')).json();
  const mail = await (
    await fetch(TEST_MAIL + '/api/v1/message/' + messages.find((m) => m.Subject.includes('인증번호')).ID)
  ).json();
  return mail.Text.match(/[0-9]{8}/)[0];
}
try {
  const staff = await browser.newPage({ serviceWorkers: 'block' });
  staff.setDefaultTimeout(10000);
  for (const width of [390, 1360]) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
    page.setDefaultTimeout(8000);
    const intercept = async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: TEST_API + url.pathname + url.search });
      await route.fulfill({ response });
    };
    await page.route('**/api/**', intercept);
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
    await button('6,000원 결제하기');
    await button('승인 성공');
    await page.waitForURL('**/order/complete?id=*');
    await check('.receipt');
    await page.locator('.pay-stack summary').first().click();
    await fill({ reason: '테스트' });
    page.once('dialog', (d) => d.accept());
    await button('6,000원 취소하기');
    await page.getByRole('heading', { name: '결제 취소', exact: true }).waitFor();
    const post = async (path, data, client = page.request) => {
      const { csrf } = await (await client.get(TEST_API + '/api/auth/session')).json();
      const res = await client.post(TEST_API + '/api/' + path, {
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
    await button('6,000원 결제하기');
    await button('승인 거절');
    await page.getByRole('heading', { name: '결제 실패', exact: true }).waitFor();
    await page.goto(base + '/my/orders');
    await check('.order-row');
    assert.equal(await page.locator('.order-row').count(), 1);
    await page.goto(base + '/product?id=1');
    await page.getByRole('spinbutton').fill('2');
    await button('바로 구매');
    await check('.receipt');
    await fill({ buyer: '구매자' });
    await button('주문하고 재고 예약하기');
    await button('9,000원 결제하기');
    await button('승인 성공');
    await page.waitForURL('**/order/complete?id=*');
    const query = new URL(page.url()).search;
    await staff.setViewportSize({ width, height: 850 });
    if (width === 390) {
      await staff.route('**/api/**', intercept);
      const owner = { email: 'admin@example.org' };
      await post(
        'auth/admin/code',
        { account: owner, password: process.env.ADMIN_BOOTSTRAP_PASSWORD },
        staff.request,
      );
      await post('auth/admin/verify', { account: owner, code: await code() }, staff.request);
    }
    const action = async (target, name) => {
      target.once('dialog', (d) => d.accept());
      await target.getByRole('button', { name, exact: true }).click();
    };
    await staff.goto(base + '/admin/order' + query);
    await staff.getByRole('button', { name: '상품 준비 시작' }).click();
    await staff.getByRole('heading', { name: '상품 준비 중', exact: true }).waitFor();
    await staff.locator('input[name=tracking]').fill('11110000' + width);
    await action(staff, '발송 처리');
    await staff.getByRole('button', { name: '배송 완료 처리' }).waitFor();
    await page.goto(base + '/delivery' + query);
    await check('.after-order');
    await action(page, '수령 확인');
    await page.getByText('배송 완료', { exact: true }).waitFor();
    await page.goto(base + '/claim' + query);
    await fill({ reason: '부품 파손' });
    await button('신청하기');
    await check('.service-entry');
    await staff.reload();
    await staff.locator('input[name=tracking]').fill('22220000' + width);
    await staff.getByRole('button', { name: '회수 등록' }).click();
    await staff.locator('input[name=restock]').fill('1');
    await staff.getByRole('button', { name: '검수 완료' }).click();
    await action(staff, '3,000원 환불');
    await staff.getByText('반품 · 환불 완료').waitFor();
    await page.goto(base + '/claim/detail' + query);
    await page.getByText(/누적 환불 3,000원 · 남은 결제 금액 6,000원/).waitFor();
    await check('.service-entry');
    await page.goto(base + '/inquiry' + query);
    await page.locator('textarea').fill('환불 문의');
    await button('문의 등록');
    await page.getByText('답변 대기').waitFor();
    await staff.reload();
    await staff.locator('textarea').fill('환불 처리했습니다.');
    await staff.getByRole('button', { name: '답변 등록' }).click();
    await staff.getByText('답변 완료').waitFor();
    await page.reload();
    await page.getByText('답변 · 환불 처리했습니다.').waitFor();
    await check('.service-entry');

    await page.goto(base + '/reviews');
    await page
      .getByText(/후기 작성/)
      .first()
      .click();
    await page.locator('textarea').fill('귀여운 치즈 고양이');
    await button('리뷰 등록');
    await page.getByText('귀여운 치즈 고양이', { exact: true }).first().waitFor();
    await check('.community article');
    await page.goto(base + '/product?id=1');
    await button('♡ 찜하기');
    await page.getByRole('button', { name: '♥ 찜 해제' }).waitFor();
    await page.goto(base + '/wishlist');
    await check('.community article');
    await page.goto(base + '/my');
    await check('.community .order-card');
    await page.goto(base + '/benefits');
    await page.getByRole('heading', { name: '적립금 30원' }).waitFor();
    await check('.community');
    const members = await (
      await staff.request.get(TEST_API + '/api/admin/members?q=' + encodeURIComponent(email))
    ).json();
    if (width === 390)
      await post(
        'admin/promotions',
        { title: '테스트 쿠폰', amount: 500, minimum: 3000, expires: '2099-01-01' },
        staff.request,
      );
    await post('admin/promotions/1/issue/' + members[0].id, {}, staff.request);
    await page.goto(base + '/product?id=1');
    await button('바로 구매');
    await page.locator('.community select').selectOption({ index: 1 });
    await button('전액 사용');
    await page.getByText('5,470원', { exact: true }).waitFor();
    await fill({ buyer: '구매자' });
    await button('주문하고 재고 예약하기');
    await button('5,470원 결제하기');
    await button('승인 거절');
    await page.getByRole('heading', { name: '결제 실패', exact: true }).waitFor();
    await page.goto(base + '/benefits');
    await page.getByRole('heading', { name: '적립금 30원' }).waitFor();
    await page
      .getByText(/사용 가능/)
      .first()
      .waitFor();
    await check('.community');
    await page.close();
  }
} finally {
  await browser.close();
}
