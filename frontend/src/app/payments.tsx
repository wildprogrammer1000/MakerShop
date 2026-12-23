'use client';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import { request } from './shop-api';
import './payments.css';

export const orderLabels: Record<string, string> = {
  PENDING: '결제 대기',
  VERIFYING: '결제 확인 중',
  PAID: '결제 완료',
  REFUNDING: '취소 확인 중',
  CANCELED: '결제 취소',
  EXPIRED: '예약 만료',
  FAILED: '결제 실패',
};
const labels: Record<string, string> = {
  READY: '결제 준비',
  IN_PROGRESS: '승인 진행 중',
  UNKNOWN: '승인 확인 필요',
  DONE: '결제 완료',
  FAILED: '결제 실패',
  CANCELING: '취소 확인 중',
  CANCELED: '전액 취소',
  EXPIRED: '예약 만료',
};
function eventLabel(type: string) {
  const sources: Record<string, string> = {
    WEBHOOK: '웹훅 검증',
    MANUAL: '관리자 조회',
    SCHEDULED: '자동 조회',
    APPROVAL: '승인 응답',
    REFUND: '취소 응답',
  };
  if (type.startsWith('RETURN_')) return '반품 환불 완료 · ' + type.slice(7);
  const [source, state] = type.split('_');
  return (
    labels[type] ||
    (sources[source]
      ? sources[source] + ' · ' + (state === 'UNKNOWN' ? '결과 미확정' : labels[state] || state)
      : type)
  );
}
export type Payment = {
  attempt: string;
  number: string;
  provider: string;
  amount: number;
  status: string;
  method: string | null;
  reason: string | null;
  created: string;
  updated: string;
};
type History = {
  shipped: boolean;
  returned: number;
  payment: Payment;
  events: { type: string; time: string }[];
  refund: {
    actor: number | null;
    reason: string;
    amount: number;
    requested: string;
    completed: string | null;
  } | null;
};
const won = (n: number) => n.toLocaleString('ko-KR') + '원';
const date = (value: string) => new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
const returnKey = 'makershop:payment';
const target = (p: Payment) => (p.status === 'DONE' ? '/order/complete' : '/order') + '?id=' + p.number;

export function PaymentResult() {
  const started = useRef(false);
  const [error, setError] = useState('');
  const [number, setNumber] = useState('');
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(location.search);
    history.replaceState(null, '', location.pathname);
    async function processResult() {
      const saved = JSON.parse(sessionStorage.getItem(returnKey) || 'null');
      if (!saved || saved.state !== params.get('state') || !/^[a-f0-9]{32}$/.test(saved.attempt))
        throw Error('결제를 시작한 브라우저에서 주문 상태를 확인해 주세요.');
      setNumber(saved.number);
      if (params.get('fail') === '1') {
        await request('shop/payments/' + saved.attempt + '/abandon', 'POST', {});
        throw Error('결제 인증이 완료되지 않았어요. 주문 상세에서 다시 시도할 수 있습니다.');
      }
      if (
        params.get('orderId') !== saved.attempt ||
        Number(params.get('amount')) !== saved.amount ||
        !params.get('paymentKey')
      )
        throw Error('결제 정보가 주문과 일치하지 않아요.');
      const payment = await request<Payment>('shop/payments/confirm', 'POST', {
        orderId: saved.attempt,
        paymentKey: params.get('paymentKey'),
        amount: saved.amount,
      });
      sessionStorage.removeItem(returnKey);
      location.replace(target(payment));
    }
    processResult().catch((e) => setError(e.message));
  }, []);
  return (
    <main className="shop">
      <div className="shop-main">
        <h1>{error ? '결제 결과 확인' : '결제 확인 중'}</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <p>중복 결제를 피하려면 먼저 주문 상태를 확인해 주세요.</p>
            <a className="shop-btn" href={number ? '/order?id=' + number : '/my/orders'}>
              주문 확인
            </a>
            　<a href="/guest-order">비회원 주문 조회</a>
          </>
        ) : (
          <p role="status">승인 결과를 확인하고 있습니다.</p>
        )}
      </div>
    </main>
  );
}

function Cancel({ payment, admin, refresh }: { payment: Payment; admin: boolean; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get('reason')).trim();
    if (!reason || busy || !confirm(won(payment.amount) + ' 전액을 취소할까요?')) return;
    setBusy(true);
    setError('');
    try {
      await request((admin ? 'admin' : 'shop') + '/payments/' + payment.attempt + '/cancel', 'POST', {
        reason,
      });
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>전액 취소</summary>
      <form className="pay-stack" onSubmit={submit}>
        <label>
          취소 사유
          <input name="reason" required maxLength={160} pattern=".*\S.*" />
        </label>
        <button className={admin ? '' : 'shop-btn'} disabled={busy}>
          {won(payment.amount)} 취소하기
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  );
}

export function PaymentPanel({
  shipped,
  order,
  payment,
  mode,
  admin,
}: {
  shipped: boolean;
  order: { number: string; status: string; total: number; expires: string };
  payment?: Payment | null;
  mode: string;
  admin: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const [local, setLocal] = useState<Payment>();
  const refresh = () => location.reload();
  async function open() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { payment: p, clientKey } = await request<{ payment: Payment; clientKey: string }>(
        'shop/orders/' + order.number + '/payment',
        'POST',
        {},
      );
      const state = crypto.randomUUID();
      sessionStorage.setItem(
        returnKey,
        JSON.stringify({ attempt: p.attempt, number: p.number, amount: p.amount, state }),
      );
      if (p.provider === 'LOCAL') {
        setLocal(p);
        dialog.current?.showModal();
        return;
      }
      const { loadTossPayments, ANONYMOUS } = await import('@tosspayments/tosspayments-sdk');
      const toss = await loadTossPayments(clientKey);
      const result = location.origin + '/payment/result?state=' + state;
      await toss.payment({ customerKey: ANONYMOUS }).requestPayment({
        method: 'CARD',
        amount: { currency: 'KRW', value: p.amount },
        orderId: p.attempt,
        orderName: 'MakerShop 미니 피규어',
        successUrl: result,
        failUrl: result + '&fail=1',
        windowTarget: 'self',
      });
    } catch (e) {
      setError((e as Error).message || '결제창을 열지 못했어요.');
    } finally {
      setBusy(false);
    }
  }
  function simulate(choice: string) {
    if (!local || busy) return;
    const saved = JSON.parse(sessionStorage.getItem(returnKey) || '{}');
    setBusy(true);
    location.assign(
      '/payment/result?' +
        new URLSearchParams({
          state: saved.state,
          orderId: local.attempt,
          amount: String(local.amount),
          paymentKey: choice + '-' + local.attempt,
        }),
    );
  }
  const pending = order.status === 'PENDING' && Date.parse(order.expires) > Date.now();
  const checking = ['VERIFYING', 'REFUNDING'].includes(order.status);
  return (
    <div className="order-card pay-stack">
      <h2>결제 정보</h2>
      {payment && (
        <>
          <p>
            {labels[payment.status]} ·{' '}
            {payment.provider === 'LOCAL' ? '로컬 모의 결제' : '토스페이먼츠 테스트'} {payment.method}
          </p>
          <p>
            결제번호　{payment.attempt}
            <br />
            처리 시각　{date(payment.updated)}
          </p>
          {payment.reason && <p>{payment.reason}</p>}
          {admin && <a href={'/admin/payments?id=' + payment.attempt}>결제 이력 보기 →</a>}
        </>
      )}
      {pending &&
        !admin &&
        (mode === 'DISABLED' ? (
          <p>테스트 결제가 설정되지 않았어요.</p>
        ) : (
          <>
            <p>
              {mode === 'LOCAL' ? '로컬 모의 결제' : '토스페이먼츠 테스트 · 카드 / 간편결제'} · 실제로
              청구되지 않습니다.
            </p>
            <button className="shop-btn" disabled={busy} onClick={open}>
              {won(order.total)} 결제하기
            </button>
          </>
        ))}
      {checking && (
        <>
          <p>결제사 응답을 확인하고 있어요. 확인이 끝날 때까지 재결제하지 마세요.</p>
          <button onClick={refresh}>상태 새로고침</button>
        </>
      )}
      {order.status === 'FAILED' && <a href="/products">재고 예약이 해제됐어요. 상품 다시 고르기 →</a>}
      {!shipped && order.status === 'PAID' && payment && (
        <Cancel payment={payment} admin={admin} refresh={refresh} />
      )}
      {error && <p role="alert">{error}</p>}
      <dialog ref={dialog} aria-label="모의 결제">
        <div className="pay-stack">
          <h2>로컬 모의 결제</h2>
          <p>실제 청구 없이 {won(order.total)} 결제를 테스트합니다.</p>
          <button className="shop-btn" disabled={busy} onClick={() => simulate('ok')}>
            승인 성공
          </button>
          <button disabled={busy} onClick={() => simulate('decline')}>
            승인 거절
          </button>
          <button disabled={busy} onClick={() => simulate('lost')}>
            승인 후 응답 유실
          </button>
          <button onClick={() => dialog.current?.close()}>닫기</button>
        </div>
      </dialog>
    </div>
  );
}

export function PaymentsAdmin({ review }: { review: boolean }) {
  const [rows, setRows] = useState<Payment[]>([]);
  const [detail, setDetail] = useState<History>();
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  useEffect(() => {
    let active = true;
    const id = new URLSearchParams(location.search).get('id');
    setBusy(true);
    setError('');
    const load =
      id && /^[a-f0-9]{32}$/.test(id)
        ? request<History>('admin/payments/' + id).then((h) => {
            if (active) setDetail(h);
          })
        : request<Payment[]>('admin/payments?review=' + review + '&page=' + page + '&' + filter).then(
            (list) => {
              if (active) setRows(list);
            },
          );
    load
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [page, filter, version, review]);
  async function reconcile(p: Payment) {
    if (
      p.status === 'CANCELING' &&
      !confirm('PG 조회 후 미취소 상태라면 기존 전액 취소 요청을 다시 전송합니다. 계속할까요?')
    )
      return;
    setBusy(true);
    setError('');
    try {
      setNotice('');
      const current = await request<Payment>('admin/payments/' + p.attempt + '/reconcile', 'POST', {});
      setNotice('재조회 후 기록된 상태: ' + labels[current.status]);
      refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const p = detail?.payment;
  return (
    <div className="order-page pay-stack">
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {detail && p ? (
        <>
          <a href="/admin/payments">← 결제 내역</a>
          <div className="order-card pay-stack">
            <h2>
              {labels[p.status]} · {won(p.amount)}
            </h2>
            <p>
              결제번호　{p.attempt}
              <br />
              주문번호　<a href={'/admin/order?id=' + p.number}>{p.number}</a>
              <br />
              {p.provider} · {p.method || '승인 전'} · {date(p.created)}
            </p>
            {p.reason && <p>{p.reason}</p>}
            {detail.refund && (
              <p>
                전액 취소 · {detail.refund.reason} · 처리자 {detail.refund.actor || '비회원 또는 PG'} ·{' '}
                {detail.refund.completed ? date(detail.refund.completed) : '확인 중'}
              </p>
            )}
            {['DONE', 'UNKNOWN', 'IN_PROGRESS', 'CANCELING'].includes(p.status) && (
              <button disabled={busy} onClick={() => reconcile(p)}>
                {p.status === 'CANCELING' ? 'PG 조회 및 취소 재시도' : 'PG 거래 재조회'}
              </button>
            )}
            {detail.returned > 0 && (
              <p>
                반품 환불 {won(detail.returned)} · 잔액 {won(p.amount - detail.returned)}
              </p>
            )}
            {!detail.shipped && p.status === 'DONE' && (
              <Cancel
                payment={p}
                admin
                refresh={() => {
                  setNotice('');
                  refresh();
                }}
              />
            )}
            <h2>결제 이력</h2>
            {detail.events.map((e) => (
              <p key={e.type}>
                {date(e.time)}　{eventLabel(e.type)}
              </p>
            ))}
          </div>
        </>
      ) : (
        <>
          {review && (
            <p>승인 또는 취소가 확정되지 않은 건입니다. 결제 상세에서 거래를 재조회할 수 있습니다.</p>
          )}
          <form
            className="pay-search"
            onSubmit={(e) => {
              e.preventDefault();
              const params = new URLSearchParams();
              new FormData(e.currentTarget).forEach((v, k) => {
                if (v) params.set(k, String(v));
              });
              setFilter(params.toString());
              setPage(1);
              refresh();
            }}
          >
            <label>
              결제번호 또는 주문번호
              <input name="q" maxLength={200} type="search" />
            </label>
            {!review && (
              <label>
                상태
                <select name="status">
                  <option value="">전체</option>
                  {Object.entries(labels).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              시작일
              <input type="date" name="start" />
            </label>
            <label>
              종료일
              <input type="date" name="end" />
            </label>
            <button disabled={busy}>검색</button>
          </form>
          {!busy && !rows.length && <p>해당하는 결제가 없습니다.</p>}
          {rows.slice(0, 20).map((row) => (
            <a className="order-card order-row" key={row.attempt} href={'/admin/payments?id=' + row.attempt}>
              <div>
                {date(row.created)} · {row.method || row.provider}
                <p>
                  결제 {row.attempt}
                  <br />
                  주문 {row.number}
                </p>
              </div>
              <span className="order-tag">{labels[row.status]}</span>
              <span>{won(row.amount)}　→</span>
            </a>
          ))}
          {page > 1 && (
            <button disabled={busy} onClick={() => setPage(page - 1)}>
              이전
            </button>
          )}
          {rows.length > 20 && (
            <button disabled={busy} onClick={() => setPage(page + 1)}>
              다음
            </button>
          )}
        </>
      )}
    </div>
  );
}
