'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { request } from './shop-api';
import './orders.css';
import { AfterOrder, type ServiceData } from './fulfillment';
import { PaymentPanel, orderLabels, type Payment } from './payments';

const titles = {
  delivery: '배송 조회',
  claim: '교환·반품 신청',
  'claim/detail': '교환·반품 내역',
  inquiry: '주문 문의',
  checkout: '주문서',
  addresses: '배송지 관리',
  orders: '주문 내역',
  order: '주문 상세',
  'guest-order': '비회원 주문 조회',
};
export type CustomerMode = keyof typeof titles;
type User = { email: string; nickname: string };
type Destination = { recipient: string; phone: string; postcode: string; street: string; detail: string };
type Saved = Destination & { id: number; primary: boolean };
type PickItem = { sku: number; price: number; quantity: number };
type Item = PickItem & { name: string; label: string };
import { useData, type Wallet } from './community';
type Amounts = { discount?: number; points?: number; subtotal: number; shipping: number };
type Quote = Amounts & { items: Item[]; total: number };
type Summary = {
  number: string;
  buyer: string;
  status: string;
  total: number;
  created: string;
  expires: string;
  deliveryStage?: string;
};
type View = ServiceData & {
  order: Summary;
  payment?: Payment | null;
  paymentMode: string;
  delivery: Destination & Amounts & { note: string; email: string };
  items: Item[];
};
type Draft = { items: PickItem[]; key: string };
const draftKey = 'makershop:checkout';
const won = (amount: number) => amount.toLocaleString('ko-KR') + '원';
const date = (time: string) => new Date(time).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
const stages: Record<string, string> = {
  WAITING: '발송 대기',
  PACKING: '상품 준비 중',
  SHIPPED: '배송 중',
  DELIVERED: '배송 완료',
};
const state = (order: Summary) =>
  order.deliveryStage
    ? stages[order.deliveryStage]
    : order.status === 'PENDING' && Date.parse(order.expires) <= Date.now()
      ? '만료 처리 중'
      : orderLabels[order.status] || order.status;
const field = (data: FormData, key: string) => String(data.get(key) ?? '').trim();
function destination(data: FormData): Destination {
  return {
    recipient: field(data, 'recipient'),
    phone: field(data, 'phone').replace(/[- ]/g, ''),
    postcode: field(data, 'postcode'),
    street: field(data, 'street'),
    detail: field(data, 'detail'),
  };
}

function Fields({ value }: { value?: Destination }) {
  return (
    <div className="order-fields">
      <label>
        받는 분<input name="recipient" required maxLength={40} defaultValue={value?.recipient} />
      </label>
      <label>
        연락처
        <input
          name="phone"
          type="tel"
          required
          pattern="[0-9]{2,3}-?[0-9]{3,4}-?[0-9]{4}"
          title="예: 010-1234-5678"
          placeholder="010-1234-5678"
          defaultValue={value?.phone}
        />
      </label>
      <label>
        우편번호
        <input
          name="postcode"
          inputMode="numeric"
          required
          pattern="[0-9]{5}"
          title="우편번호 5자리"
          maxLength={5}
          defaultValue={value?.postcode}
        />
      </label>
      <label className="wide">
        주소
        <input name="street" required maxLength={180} defaultValue={value?.street} />
      </label>
      <label className="wide">
        상세 주소 (선택)
        <input name="detail" maxLength={120} defaultValue={value?.detail} />
      </label>
    </div>
  );
}
function Receipt({ items, amounts }: { items: Item[]; amounts: Amounts }) {
  return (
    <div className="order-card receipt">
      <h2>주문 상품</h2>
      {items.map((i) => (
        <div className="order-row" key={i.sku}>
          <div>
            {i.name}
            <p>
              {i.label} · {won(i.price)} × {i.quantity}개
            </p>
          </div>
          <span>{won(i.quantity * i.price)}</span>
        </div>
      ))}
      <div className="order-row">
        상품 금액<span>{won(amounts.subtotal)}</span>
      </div>
      <div className="order-row">
        배송비<span>{won(amounts.shipping)}</span>
      </div>
      {!!amounts.discount && (
        <div className="order-row">
          쿠폰 할인<span>−{won(amounts.discount)}</span>
        </div>
      )}
      {!!amounts.points && (
        <div className="order-row">
          적립금 사용<span>−{won(amounts.points)}</span>
        </div>
      )}
      <div className="order-row total">
        총 주문 금액
        <span>
          {won(amounts.subtotal + amounts.shipping - (amounts.discount || 0) - (amounts.points || 0))}
        </span>
      </div>
    </div>
  );
}

export default function Orders({
  mode,
  user,
  admin = false,
}: {
  mode: CustomerMode;
  user: User | null;
  admin?: boolean;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [quote, setQuote] = useState<Quote>();
  const { data: wallet, error: walletError } = useData<Wallet>(
    mode === 'checkout' && user ? 'me/benefits' : '',
  );
  const [couponId, setCoupon] = useState(0);
  const [points, setPoints] = useState(0);
  const coupon = wallet?.coupons.find((c) => c.id === couponId);
  const discount = coupon?.amount || 0;
  const maxPoints = Math.max(0, Math.min(wallet?.balance || 0, (quote?.subtotal || 0) - discount - 1));
  const [addresses, setAddresses] = useState<Saved[]>([]);
  const [selected, setSelected] = useState<Saved>();
  const [view, setView] = useState<View>();
  const [list, setList] = useState<Summary[]>();
  const [sent, setSent] = useState(false);
  const [ready, setReady] = useState(false);
  const [filter, setFilter] = useState({ q: '', status: '', page: 1 });
  const prefix = admin ? '/admin' : '';
  useEffect(() => {
    let active = true;
    async function load() {
      const id = new URLSearchParams(location.search).get('id') || '';
      if (!user && (mode === 'orders' || mode === 'addresses')) {
        location.replace('/login?next=' + encodeURIComponent(location.pathname));
        return;
      }
      if (mode === 'checkout') {
        const data = JSON.parse(sessionStorage.getItem(draftKey) || 'null') as Draft | null;
        if (!data?.items?.length) throw Error('선택한 상품이 없어요. 상품을 다시 선택해 주세요.');
        const result = await request<Quote>('shop/quote', 'POST', { items: data.items });
        if (!active) return;
        setDraft(data);
        setQuote(result);
      }
      if (user && (mode === 'checkout' || mode === 'addresses')) {
        const rows = await request<Saved[]>('me/addresses');
        if (!active) return;
        setAddresses(rows);
        if (mode === 'checkout') setSelected(rows.find((a) => a.primary));
      }
      if (['order', 'claim', 'claim/detail', 'delivery', 'inquiry'].includes(mode)) {
        if (!/^[a-f0-9]{32}$/.test(id)) throw Error('주문번호를 확인해 주세요.');
        const result = await request<View>((admin ? 'admin' : 'shop') + '/orders/' + id);
        if (active) setView(result);
      }
      if (mode === 'orders') {
        const params = new URLSearchParams({ page: String(filter.page) });
        if (admin) {
          params.set('q', filter.q);
          params.set('status', filter.status);
        }
        const rows = await request<Summary[]>((admin ? 'admin' : 'me') + '/orders?' + params);
        if (active) setList(rows);
      }
      if (active) setReady(true);
    }
    setError('');
    setReady(false);
    load().catch((e) => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
    };
  }, [mode, user, admin, filter]);

  useEffect(() => {
    if (view && ['VERIFYING', 'REFUNDING'].includes(view.order.status)) {
      let active = true;
      const timer = setInterval(() => {
        request<View>((admin ? 'admin' : 'shop') + '/orders/' + view.order.number)
          .then((result) => {
            if (active) setView(result);
          })
          .catch((e) => {
            if (active) {
              setError(e.message);
              clearInterval(timer);
            }
          });
      }, 5000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }
    if (view?.order.status !== 'PENDING') return;
    const timer = setTimeout(
      () => location.reload(),
      Math.max(15000, Date.parse(view.order.expires) - Date.now() + 16000),
    );
    return () => clearTimeout(timer);
  }, [view, admin]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const contact = { email: field(data, 'email') };
    run(async () => {
      if (mode === 'addresses') {
        const saved = await request<Saved[]>(
          selected ? 'me/addresses/' + selected.id : 'me/addresses',
          selected ? 'PUT' : 'POST',
          { address: destination(data), primary: data.has('primary') },
        );
        setAddresses(saved);
        setSelected(undefined);
        form.reset();
        window.scrollTo(0, 0);
      } else if (mode === 'checkout' && quote && draft) {
        const result = await request<{ number: string }>(
          'shop/orders',
          'POST',
          {
            items: draft.items,
            benefits: coupon || points ? { coupon: coupon?.id ?? null, discount, points } : null,
            shipping: quote.shipping,
            buyer: field(data, 'buyer'),
            contact,
            address: destination(data),
            note: field(data, 'note'),
          },
          { key: draft.key, email: user?.email },
        );
        sessionStorage.removeItem(draftKey);
        location.replace('/order?id=' + result.number);
      } else if (mode === 'guest-order') {
        const lookup = { number: field(data, 'number').toLowerCase(), contact };
        if (!sent) {
          await request('shop/guest/code', 'POST', lookup);
          setSent(true);
        } else {
          const result = await request<{ number: string }>('shop/guest/verify', 'POST', {
            lookup,
            code: field(data, 'code'),
          });
          location.replace('/order?id=' + result.number);
        }
      } else if (mode === 'orders')
        setFilter({ q: field(data, 'q'), status: field(data, 'status'), page: 1 });
    });
  }
  return (
    <div className="order-page">
      {!admin && (
        <>
          <h1>
            {mode === 'order' && view?.order.status === 'PAID' && !view.shipment ? '주문 완료' : titles[mode]}
          </h1>
          <div className="order-links">
            {user ? (
              <>
                <a href="/my/orders">주문 내역</a>
                <a href="/my/addresses">배송지 관리</a>
              </>
            ) : (
              <a href={mode === 'checkout' ? '/login?next=/checkout' : '/login?next=/my/orders'}>
                회원 로그인
              </a>
            )}
            <a href="/guest-order">비회원 주문 조회</a>
            <a href="/cart">장바구니</a>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {!ready && !error && <p role="status">불러오는 중…</p>}
      {admin && mode === 'order' && (
        <a className="cta" href="/admin/orders">
          주문 목록
        </a>
      )}
      {ready && mode === 'checkout' && quote && (
        <form onSubmit={submit} className="order-layout">
          <div className="order-stack">
            <div className="order-card">
              <h2>주문자 정보</h2>
              {!user && <p>비회원 주문입니다. 주문 조회에 사용할 이메일을 입력해 주세요.</p>}
              <div className="order-fields">
                <label>
                  주문자 이름
                  <input name="buyer" required maxLength={40} defaultValue={user?.nickname} />
                </label>
                <label>
                  이메일
                  <input
                    name="email"
                    type="email"
                    maxLength={254}
                    required
                    readOnly={!!user}
                    defaultValue={user?.email}
                  />
                </label>
              </div>
            </div>
            <div className="order-card">
              <h2>배송 정보</h2>
              {!!addresses.length && (
                <label>
                  저장한 배송지
                  <select
                    value={selected?.id || ''}
                    onChange={(e) => setSelected(addresses.find((a) => a.id === Number(e.target.value)))}
                  >
                    <option value="">직접 입력</option>
                    {addresses.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.primary ? '[기본] ' : ''}
                        {a.recipient} · {a.street} {a.detail}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Fields key={selected?.id || 0} value={selected} />
              <label>
                배송 요청사항 (선택)
                <input name="note" maxLength={200} placeholder="예: 문 앞에 놓아 주세요" />
              </label>
            </div>
          </div>
          <div className="order-stack">
            {walletError && <p role="alert">혜택을 불러오지 못했습니다. {walletError}</p>}
            {wallet && (
              <div className="order-card community">
                <h2>쿠폰·적립금</h2>
                <label>
                  할인 쿠폰
                  <select
                    value={couponId}
                    onChange={(e) => {
                      setCoupon(Number(e.target.value));
                      setPoints(0);
                    }}
                  >
                    <option value={0}>사용 안 함</option>
                    {wallet.coupons
                      .filter((c) => c.state === 'AVAILABLE')
                      .map((c) => (
                        <option
                          key={c.id}
                          value={c.id}
                          disabled={c.minimum > quote.subtotal || c.amount >= quote.subtotal}
                        >
                          {c.title} · {won(c.amount)} 할인 ({won(c.minimum)} 이상, {c.expires}까지)
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  적립금 (최대 {won(maxPoints)})
                  <input
                    type="number"
                    min={0}
                    max={maxPoints}
                    value={points || ''}
                    placeholder="0"
                    onChange={(e) => setPoints(Number(e.target.value))}
                  />
                </label>
                <button
                  className="plain"
                  type="button"
                  disabled={!maxPoints}
                  onClick={() => setPoints(maxPoints)}
                >
                  전액 사용
                </button>
                <small>배송비 제외 상품 금액은 1원 이상 남겨야 합니다.</small>
              </div>
            )}
            <Receipt items={quote.items} amounts={{ ...quote, discount, points }} />
            <p>
              테스트 주문으로 15분간 재고를 예약합니다. 실제 결제나 배송은 진행되지 않습니다. 테스트 정보만
              입력해 주세요.{' '}
              <a href="/support" target="_blank" rel="noopener">
                배송·교환·환불 안내 ↗
              </a>
            </p>
            <button className="shop-btn" disabled={busy}>
              {busy ? '주문 처리 중…' : '주문하고 재고 예약하기'}
            </button>
          </div>
        </form>
      )}
      {ready && mode === 'addresses' && (
        <div className="order-layout">
          <div className="order-stack">
            {!addresses.length && <p>저장된 배송지가 없어요.</p>}
            {addresses.map((a) => (
              <div key={a.id} className="order-card">
                <h2>
                  {a.recipient} {a.primary && <span className="order-tag">기본 배송지</span>}
                </h2>
                <p>
                  {a.phone}
                  <br />({a.postcode}) {a.street} {a.detail}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSelected(a);
                    document.getElementById('address-editor')?.scrollIntoView();
                  }}
                >
                  수정
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('배송지를 삭제할까요?'))
                      run(async () => {
                        setAddresses(await request<Saved[]>('me/addresses/' + a.id, 'DELETE'));
                        setSelected(undefined);
                      });
                  }}
                >
                  삭제
                </button>
              </div>
            ))}
          </div>
          <form className="order-card" onSubmit={submit} key={selected?.id || 0} id="address-editor">
            <h2>{selected ? '배송지 수정' : '새 배송지'}</h2>
            <Fields value={selected} />
            <label>
              <input
                type="checkbox"
                name="primary"
                defaultChecked={selected?.primary || !addresses.length}
                disabled={selected?.primary}
              />{' '}
              기본 배송지로 지정
            </label>
            <button className="shop-btn" disabled={busy}>
              배송지 저장
            </button>
            {selected && (
              <button type="button" onClick={() => setSelected(undefined)}>
                취소
              </button>
            )}
          </form>
        </div>
      )}
      {ready && mode === 'guest-order' && (
        <form className="order-card guest-form" onSubmit={submit}>
          <h2>이메일 인증</h2>
          <label>
            주문번호
            <input name="number" required pattern="[0-9a-fA-F]{32}" maxLength={32} readOnly={sent} />
          </label>
          <label>
            주문 이메일
            <input type="email" name="email" required readOnly={sent} />
          </label>
          {sent && (
            <>
              <p role="status">주문 정보가 일치하면 인증번호가 발송됩니다. 10분 안에 입력해 주세요.</p>
              <label>
                인증번호
                <input
                  name="code"
                  inputMode="numeric"
                  required
                  pattern="[0-9]{8}"
                  maxLength={8}
                  autoComplete="one-time-code"
                />
              </label>
            </>
          )}
          <button className="shop-btn" disabled={busy}>
            {sent ? '주문 조회' : '인증번호 받기'}
          </button>
          {sent && (
            <button type="button" disabled={busy} onClick={() => setSent(false)}>
              다시 요청
            </button>
          )}
        </form>
      )}
      {admin && mode === 'orders' && (
        <form className="order-search" onSubmit={submit}>
          <label>
            주문번호 또는 주문자
            <input name="q" type="search" maxLength={80} />
          </label>
          <label>
            주문 상태
            <select name="status">
              <option value="">전체</option>
              {Object.entries(orderLabels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <button disabled={busy}>검색</button>
        </form>
      )}
      {ready && list && (
        <div className="order-stack">
          {!list.length && <p>주문 내역이 없어요.</p>}
          {list.slice(0, 20).map((o) => (
            <a className="order-card order-row" key={o.number} href={prefix + '/order?id=' + o.number}>
              <div>
                {date(o.created)} · {o.buyer}
                <p>{o.number}</p>
              </div>
              <span className="order-tag">{state(o)}</span>
              <span>{won(o.total)}　→</span>
            </a>
          ))}
          <div>
            {filter.page > 1 && (
              <button onClick={() => setFilter({ ...filter, page: filter.page - 1 })}>이전</button>
            )}
            {list.length > 20 && (
              <button onClick={() => setFilter({ ...filter, page: filter.page + 1 })}>다음</button>
            )}
          </div>
        </div>
      )}
      {ready && view && mode !== 'order' && (
        <div className="service-page">
          <p>주문번호　{view.order.number}</p>
          <AfterOrder mode={mode} admin={admin} view={view} />
        </div>
      )}
      {ready && view && mode === 'order' && (
        <div className="order-layout">
          <div className="order-stack">
            <div className="order-card">
              <h2>
                {view.shipment ? (view.shipment.delivered ? '배송 완료' : '배송 중') : state(view.order)}
              </h2>
              <p>주문번호　{view.order.number}</p>
              <p>주문 시각　{date(view.order.created)}</p>
              {view.order.status === 'PENDING' && (
                <p>
                  예약 만료 시각　{date(view.order.expires)}
                  <br />
                  기한 내 결제하지 않으면 재고 예약이 해제됩니다.
                </p>
              )}
              {view.order.status === 'EXPIRED' && <p>예약된 재고가 해제되었습니다.</p>}
              {!admin && !user && <p>다시 조회하려면 주문번호를 보관해 주세요. 이메일 인증이 필요합니다.</p>}
            </div>
            <div className="order-card">
              <h2>주문자 및 배송 정보</h2>
              <p>
                {view.order.buyer} · {view.delivery.email}
              </p>
              <p>
                {view.delivery.recipient} · {view.delivery.phone}
                <br />({view.delivery.postcode}) {view.delivery.street} {view.delivery.detail}
              </p>
              <p>배송 요청사항　{view.delivery.note || '없음'}</p>
            </div>
            <div id="service">
              <AfterOrder mode={mode} admin={admin} view={view} />
            </div>
          </div>
          <div className="order-stack">
            <Receipt amounts={view.delivery} items={view.items} />
            {!admin && user && view.shipment?.delivered && view.order.status === 'PAID' && (
              <a href="/reviews">구매 후기 작성 →</a>
            )}
            <PaymentPanel
              shipped={!!view.shipment}
              order={view.order}
              payment={view.payment}
              mode={view.paymentMode}
              admin={admin}
            />
          </div>
        </div>
      )}
    </div>
  );
}
