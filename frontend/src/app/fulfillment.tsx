'use client';
import { useState, useEffect, type ReactNode, type FormEvent } from 'react';
import { request } from './shop-api';
import './orders.css';

type Parcel = { carrier: string; tracking: string };
type Claim = Parcel & {
  id: string;
  kind: string;
  state: string;
  sku: number;
  quantity: number;
  reason: string;
  note: string;
  replacementTracking: string;
  replacementCarrier: string;
  label: string;
  amount: number;
  restock: number;
};
type Item = { sku: number; name: string; label: string; quantity: number; price: number };
export type ServiceData = {
  packing?: boolean;
  shipment?: Parcel & { sent: string; delivered: string | null };
  claims?: Claim[];
  options?: { original: number; sku: number; label: string; available: boolean }[];
  inquiries?: { id: string; question: string; answer: string; created: string }[];
};
const states: Record<string, string> = {
  PACKING: '상품 준비 중',
  PAID: '발송 대기',
  SHIPPED: '배송 중',
  DELIVERED: '배송 완료',
  RETURN: '반품',
  EXCHANGE: '교환',
  REQUESTED: '접수',
  COLLECTING: '회수 중',
  INSPECTED: '검수 완료',
  REFUNDING: '환불 확인 중',
  REFUNDED: '환불 완료',
  RESHIPPED: '재배송 중',
  EXCHANGED: '교환 완료',
  REJECTED: '반려',
  WITHDRAWN: '철회',
  OPEN: '답변 대기',
  ANSWERED: '답변 완료',
};
const carriers = ['CJ대한통운', '한진택배', '우체국택배', '롯데택배', '로젠택배'];
const won = (n: number) => n.toLocaleString('ko-KR') + '원';
const koreanTime = (time: string) =>
  new Date(time.replace(' ', 'T') + 'Z').toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
function Tracking({ carrier, tracking }: { carrier: string; tracking: string }) {
  return (
    <p>
      {carrier} · 운송장 {tracking}　
      <button
        type="button"
        className="plain"
        onClick={async (e) => {
          const button = e.currentTarget;
          try {
            await navigator.clipboard.writeText(tracking);
            button.textContent = '복사 완료';
          } catch {
            button.textContent = '번호를 직접 복사해 주세요';
          }
        }}
      >
        번호 복사
      </button>
    </p>
  );
}
function Dispatch() {
  return (
    <div className="order-fields">
      <label>
        택배사
        <select name="carrier">
          {carriers.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        운송장 번호
        <input
          name="tracking"
          inputMode="numeric"
          pattern="[0-9]{8,20}"
          required
          placeholder="숫자 8~20자리"
        />
      </label>
    </div>
  );
}
function Action({
  path,
  label,
  children,
  confirmText,
  body,
}: {
  path: string;
  label: string;
  children?: ReactNode;
  confirmText?: string;
  body?: (data: FormData) => unknown;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    if (confirmText && !confirm(confirmText)) return;
    setBusy(true);
    setError('');
    try {
      await request(path, 'POST', body ? body(data) : Object.fromEntries(data));
      location.reload();
    } catch (e) {
      setBusy(false);
      setError((e as Error).message);
    }
  }
  return (
    <form className="order-stack" onSubmit={send}>
      {children}
      <button disabled={busy}>{busy ? '처리 중…' : label}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
function NewClaim({
  items,
  options = [],
  path,
}: {
  items: Item[];
  options: ServiceData['options'];
  path: string;
}) {
  const [sku, setSku] = useState(items[0]?.sku);
  const [kind, setKind] = useState('RETURN');
  const item = items.find((i) => i.sku === sku) || items[0];
  if (!item) return <p>신청 가능한 수량이 없습니다.</p>;
  return (
    <Action
      path={path + 'claims'}
      label="신청하기"
      body={(d) => ({
        kind,
        sku: item.sku,
        quantity: Number(d.get('quantity')),
        reason: d.get('reason'),
        replacement: kind === 'EXCHANGE' ? Number(d.get('replacement')) : null,
      })}
    >
      <label>
        상품
        <select value={item.sku} onChange={(e) => setSku(Number(e.target.value))}>
          {items.map((i) => (
            <option key={i.sku} value={i.sku}>
              {i.name} · {i.label}
            </option>
          ))}
        </select>
      </label>
      <div className="order-fields">
        <label>
          신청 유형
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="RETURN">반품</option>
            <option value="EXCHANGE">교환</option>
          </select>
        </label>
        <label>
          수량
          <input
            key={item.sku}
            type="number"
            name="quantity"
            min={1}
            max={item.quantity}
            defaultValue={1}
            required
          />
        </label>
      </div>
      {kind === 'EXCHANGE' && (
        <label>
          교환 옵션 · 동일 가격만 가능
          <select key={item.sku} name="replacement" required defaultValue="">
            <option value="">옵션 선택</option>
            {options
              .filter((o) => o.original === item.sku)
              .map((o) => (
                <option key={o.sku} disabled={!o.available} value={o.sku}>
                  {o.label}
                  {!o.available ? ' · 품절' : ''}
                </option>
              ))}
          </select>
          품절이면 다른 옵션을 선택하거나 반품으로 신청해 주세요.
        </label>
      )}
      <label>
        신청 사유
        <input name="reason" required maxLength={200} />
      </label>
      <p>테스트 기간에는 회수비가 없습니다. 전체 반품 시 최초 배송비도 환불합니다.</p>
    </Action>
  );
}
function HandleClaim({ c, path, amount }: { c: Claim; path: string; amount: number }) {
  const url = path + 'claims/' + c.id;
  const parcel = (state: string) => (d: FormData) => ({ state, parcel: Object.fromEntries(d) });
  switch (c.state) {
    case 'REQUESTED':
      return (
        <>
          <Action path={url} label="회수 등록" body={parcel('COLLECTING')}>
            <Dispatch />
          </Action>
          <details>
            <summary>신청 반려</summary>
            <Action path={url} label="반려 확정" body={(d) => ({ state: 'REJECTED', note: d.get('note') })}>
              <label>
                반려 사유
                <input name="note" maxLength={200} required />
              </label>
            </Action>
          </details>
        </>
      );
    case 'COLLECTING':
      return (
        <Action
          path={url}
          label="검수 완료"
          body={(d) => ({ state: 'INSPECTED', restock: Number(d.get('restock')), note: d.get('note') })}
        >
          <label>
            재판매 가능 수량 · 최대 {c.quantity}개
            <input required type="number" name="restock" min={0} max={c.quantity} />
          </label>
          <label>
            검수 결과 (고객 공개)
            <input name="note" maxLength={200} />
          </label>
        </Action>
      );
    case 'INSPECTED':
      return c.kind === 'EXCHANGE' ? (
        <Action
          path={url}
          label="재발송"
          body={parcel('RESHIPPED')}
          confirmText={c.label + ' ' + c.quantity + '개를 발송할까요?'}
        >
          <Dispatch />
        </Action>
      ) : (
        <Action
          path={url}
          label={won(amount) + ' 환불'}
          body={() => ({ state: 'REFUNDING', amount })}
          confirmText={
            c.quantity + '개 반품 · ' + won(amount) + '을 환불하고 ' + c.restock + '개를 재입고할까요?'
          }
        />
      );
    case 'REFUNDING':
      return (
        <Action
          path={url}
          label="거래 재조회 및 환불 재시도"
          body={() => ({ state: 'RECHECK' })}
          confirmText={won(c.amount) + ' 환불 여부를 확인하고 미처리 시 다시 요청할까요?'}
        />
      );
    case 'RESHIPPED':
      return <Action path={url} label="교환 수령 확인" body={() => ({ state: 'EXCHANGED' })} />;
    default:
      return null;
  }
}
export function AfterOrder({
  view,
  admin,
  mode,
}: {
  view: ServiceData & {
    items: Item[];
    order: { number: string; status: string };
    delivery: { subtotal: number; shipping: number; points?: number; discount?: number };
    refunds?: Record<string, { cash: number; credit: number; debit: number; restore: boolean }>;
  };
  admin: boolean;
  mode: string;
}) {
  const { shipment: s, claims = [], inquiries = [], items, order, delivery } = view;
  const path = (admin ? 'admin' : 'shop') + '/orders/' + order.number + '/';
  const link = '?id=' + order.number;
  const active = claims.some((c) => !['REFUNDED', 'EXCHANGED', 'REJECTED', 'WITHDRAWN'].includes(c.state));
  const available = items
    .map((i) => ({
      ...i,
      quantity:
        i.quantity -
        claims
          .filter((c) => c.sku === i.sku && ['REFUNDED', 'EXCHANGED'].includes(c.state))
          .reduce((n, c) => n + c.quantity, 0),
    }))
    .filter((i) => i.quantity > 0);
  const returned = claims.filter((c) => c.state === 'REFUNDED').reduce((n, c) => n + c.amount, 0);
  const full = admin || mode === 'order';
  return (
    <div className="order-stack after-order">
      {!admin && (
        <div className="order-links">
          <a href={'/order' + link}>주문 상세</a>
          <a href={'/delivery' + link}>배송 조회</a>
          <a href={'/claim/detail' + link}>교환·반품 내역</a>
          <a href={'/inquiry' + link}>주문 문의</a>
        </div>
      )}
      {(full || mode === 'delivery') && (
        <section className="order-card">
          <h2>배송 조회</h2>
          {s ? (
            <>
              <strong>{s.delivered ? '배송 완료' : '배송 중'}</strong>
              <Tracking {...s} />
              <p>
                발송 {koreanTime(s.sent)} {s.delivered && ' · 수령 ' + koreanTime(s.delivered)}
              </p>
              {!s.delivered && (
                <>
                  <p>발송 후 즉시 취소할 수 없습니다. 상품 수령 후 교환·반품을 신청해 주세요.</p>
                  <Action
                    path={path + (admin ? 'delivered' : 'received')}
                    label={admin ? '배송 완료 처리' : '수령 확인'}
                    confirmText="상품 수령을 확인하셨나요?"
                  />
                </>
              )}
            </>
          ) : order.status === 'PAID' ? (
            <>
              <strong>{view.packing ? '상품 준비 중' : '발송 대기'}</strong>
              {admin && !view.packing && <Action path={path + 'pack'} label="상품 준비 시작" />}
              {admin && (
                <Action
                  path={path + 'ship'}
                  label="발송 처리"
                  confirmText="운송장을 등록하고 발송 처리할까요? 이후 즉시 취소할 수 없습니다."
                >
                  <Dispatch />
                </Action>
              )}
            </>
          ) : (
            <p>발송 내역이 없습니다.</p>
          )}
        </section>
      )}
      {(full || mode.startsWith('claim')) && (
        <section className="order-card">
          <h2>교환·반품</h2>
          {returned > 0 && (
            <p>
              누적 환불 {won(returned)} · 남은 결제 금액{' '}
              {won(
                delivery.subtotal +
                  delivery.shipping -
                  (delivery.discount || 0) -
                  (delivery.points || 0) -
                  returned,
              )}
            </p>
          )}
          {!s?.delivered ? (
            <p>수령 확인 후 신청할 수 있습니다.</p>
          ) : (
            !admin &&
            !active &&
            available.length > 0 &&
            (mode === 'claim' ? (
              <NewClaim items={available} options={view.options} path={path} />
            ) : (
              <a className="shop-btn" href={'/claim' + link}>
                교환·반품 신청
              </a>
            ))
          )}
          {!claims.length && mode !== 'claim' && <p>신청 내역이 없습니다.</p>}
          {claims.map((c) => {
            const i = items.find((i) => i.sku === c.sku)!;
            const value = i.price * c.quantity;
            return (
              <div key={c.id} className="order-stack service-entry">
                <strong>
                  {states[c.kind]} · {states[c.state]}
                </strong>
                <p>
                  {i.name} · {i.label} × {c.quantity}개 {c.label && ' → ' + c.label}
                </p>
                <p>신청 사유 · {c.reason}</p>
                {c.tracking && (
                  <>
                    <b>회수</b>
                    <Tracking {...c} />
                  </>
                )}
                {c.note && <p>{c.note}</p>}
                {admin && <p>재판매 가능 {c.restock}개</p>}
                {c.replacementTracking && (
                  <>
                    <b>재배송</b>
                    <Tracking carrier={c.replacementCarrier} tracking={c.replacementTracking} />
                  </>
                )}
                {view.refunds?.[c.id] && (
                  <p>
                    환불 예정 {won(view.refunds[c.id].cash)} · 사용 적립금 복원{' '}
                    {won(view.refunds[c.id].credit)} · 구매 적립금 회수 {won(view.refunds[c.id].debit)}
                    {view.refunds[c.id].restore && ' · 쿠폰 복원'}
                  </p>
                )}
                {c.amount > 0 && <p>환불 금액 {won(c.amount)}</p>}
                {admin ? (
                  <HandleClaim
                    path={path}
                    c={c}
                    amount={
                      view.refunds?.[c.id]?.cash ??
                      value + (value + returned === delivery.subtotal ? delivery.shipping : 0)
                    }
                  />
                ) : (
                  c.state === 'REQUESTED' && (
                    <Action
                      label="신청 철회"
                      path={path + 'claims/' + c.id + '/withdraw'}
                      confirmText="신청을 철회할까요?"
                    />
                  )
                )}
              </div>
            );
          })}
        </section>
      )}
      {(full || mode === 'inquiry') && (
        <section className="order-card">
          <h2>주문 문의</h2>
          {!admin && (
            <Action path={path + 'inquiries'} label="문의 등록">
              <label>
                비공개 문의
                <textarea
                  name="text"
                  required
                  maxLength={1000}
                  placeholder="주문에 관한 질문을 남겨 주세요."
                />
              </label>
            </Action>
          )}
          {!inquiries.length && <p>등록된 문의가 없습니다.</p>}
          {inquiries.map((q) => (
            <div key={q.id} className="order-stack service-entry">
              <strong>{q.answer ? '답변 완료' : '답변 대기'}</strong>
              <p>{q.question}</p>
              {q.answer ? (
                <p>답변 · {q.answer}</p>
              ) : (
                admin && (
                  <Action path={path + 'inquiries/' + q.id} label="답변 등록">
                    <label>
                      답변
                      <textarea name="text" required maxLength={1000} />
                    </label>
                  </Action>
                )
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
type Ticket = { number: string; id: string; title: string; state: string; created: string };
export function Queue({ mode }: { mode: string }) {
  const [rows, setRows] = useState<Ticket[]>(),
    [error, setError] = useState('');
  const [params, setParams] = useState({ q: '', all: false, waiting: false, page: 1 });
  useEffect(() => {
    let live = true;
    const query = new URLSearchParams(location.search);
    const filter = {
      q: query.get('q') || '',
      waiting: query.get('waiting') === 'true',
      all: query.get('all') === 'true',
      page: Number(query.get('page')) || 1,
    };
    setParams(filter);
    request<Ticket[]>('admin/fulfillment/' + mode + '?' + query)
      .then((r) => {
        if (live) setRows(r);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [mode]);
  const pageLink = (page: number) =>
    '?' +
    new URLSearchParams({
      q: params.q,
      waiting: String(params.waiting),
      all: String(params.all),
      page: String(page),
    });
  return (
    <div className="order-page order-stack">
      <form className="order-search" key={JSON.stringify(params)}>
        <label>
          주문번호
          <input type="search" name="q" maxLength={32} defaultValue={params.q} />
        </label>
        <div>
          {mode === 'shipments' && (
            <label>
              <input type="checkbox" name="waiting" value="true" defaultChecked={params.waiting} /> 미발송만
            </label>
          )}
          <label>
            <input type="checkbox" name="all" value="true" defaultChecked={params.all} /> 완료 포함
          </label>
        </div>
        <button>검색</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {rows?.length === 0 && <p>처리할 항목이 없습니다.</p>}
      {rows?.slice(0, 20).map((r) => (
        <a className="order-card order-row" key={r.id} href={'/admin/order?id=' + r.number + '#service'}>
          <div>
            {states[r.title] || r.title}
            <p>{r.number}</p>
          </div>
          <span className="order-tag">{states[r.state]}</span>
          <span>{koreanTime(r.created)} →</span>
        </a>
      ))}
      <div className="order-links">
        {params.page > 1 && <a href={pageLink(params.page - 1)}>이전</a>}
        {rows && rows.length > 20 && <a href={pageLink(params.page + 1)}>다음</a>}
      </div>
    </div>
  );
}
