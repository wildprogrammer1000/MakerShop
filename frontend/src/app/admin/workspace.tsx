'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import type { EventRow } from '../account';
import type { Data } from './catalog';
import './workspace.css';

const paths = {
  members: 'M15 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 21a8 7 0 0 1 16 0M18 4a4 4 0 0 1 0 8',
  reviews: 'M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z',
  promotions: 'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM14 6v2m0 3v2m0 3v2',
  content: 'M4 3h16v18H4zM8 8h8M8 12h8M8 16h5',
  shipments:
    'M2 5h12v12H2zM14 9h4l4 5v3h-8M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  claims: 'M3 8h13a5 5 0 0 1 0 10H9M8 3 3 8l5 5',
  inquiries: 'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',
  payments: 'M3 5h18v14H3zM3 10h18M6 15h4',
  reconciliation: 'M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6M21 13a9 9 0 0 1-16 5l-2-3m0 6v-6h6',
  orders: 'M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6M9 13h4',
  display: 'M3 4h18v16H3zM3 11h18M11 11v9',
  settings:
    'M2 5h12v12H2zM14 9h4l4 5v3h-8M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  dashboard: 'M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z',
  products: 'M12 2 2.5 7v10l9.5 5 9.5-5V7L12 2ZM3 7l9 5 9-5M12 12v10M7 5l9.5 5',
  categories: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18',
  inventory: 'M2 8 12 3l10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  audit: 'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0',
  logout: 'M10 3H4v18h6M10 12h12m-5-5 5 5-5 5',
  store:
    'M4 12v9h16v-9M4 3h16l2 6a3.33 3.33 0 0 1-6.67 0 3.33 3.33 0 0 1-6.66 0A3.33 3.33 0 0 1 2 9L4 3ZM10 21v-6h4v6',
  menu: 'M3 5h18M3 12h18M3 19h18',
  close: 'M5 5l14 14M19 5 5 19',
  plus: 'M12 4v16M4 12h16',
  arrow: 'M9 5l7 7-7 7',
  check: 'M4 12l5 5L20 6',
  warning: 'M12 8v5m0 3v.1M12 2 1 21h22Z',
};
function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
const groups = [
  ['개요', [['dashboard', '대시보드', '/admin']]],
  [
    '상품 관리',
    [
      ['products', '상품 목록', '/admin/products'],
      ['categories', '카테고리', '/admin/categories'],
      ['inventory', '재고 관리', '/admin/inventory'],
    ],
  ],
  [
    '주문·결제',
    [
      ['orders', '주문 관리', '/admin/orders'],
      ['shipments', '배송 관리', '/admin/shipments'],
      ['claims', '교환·반품', '/admin/claims'],
      ['inquiries', '주문 문의', '/admin/inquiries'],
      ['payments', '결제 내역', '/admin/payments'],
      ['reconciliation', '결제 대사', '/admin/reconciliation'],
    ],
  ],
  [
    '회원·혜택',
    [
      ['members', '회원 관리', '/admin/members'],
      ['reviews', '리뷰 관리', '/admin/reviews'],
      ['promotions', '쿠폰 관리', '/admin/promotions'],
      ['content', '공지·FAQ', '/admin/content'],
    ],
  ],
  [
    '운영 관리',
    [
      ['display', '진열 관리', '/admin/display'],
      ['settings', '배송비 설정', '/admin/settings'],
      ['audit', '활동 기록', '/admin/audit'],
      ['profile', '내 계정', '/my/profile'],
    ],
  ],
] as const;

type ShellProps = {
  mode: string;
  title: string;
  user: { nickname: string; email: string };
  busy: boolean;
  logout: () => void;
  children: ReactNode;
};
export function AdminShell({ mode, title, user, busy, logout, children }: ShellProps) {
  const drawer = useRef<HTMLDialogElement>(null);
  const selected = mode === 'order' ? 'orders' : mode === 'product' ? 'products' : mode;
  const group = groups.find(([, items]) => items.some(([key]) => key === selected))?.[0];
  useEffect(() => {
    const desktop = matchMedia('(min-width: 821px)');
    function close() {
      if (desktop.matches) drawer.current?.close();
    }
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);
  const sidebar = (
    <div className="ms-side">
      <div className="ms-word">
        <a href="/admin">
          <i>
            <Icon name="products" />
          </i>
          MakerShop<span>.</span>
        </a>
        <button className="ms-mobile" aria-label="메뉴 닫기" onClick={() => drawer.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
      <nav aria-label="관리자 메뉴">
        {groups.map(([label, items]) => (
          <div key={label}>
            <div className="ms-group">{label}</div>
            {items.map(([key, text, href]) => (
              <a key={key} href={href} aria-current={selected === key ? 'page' : undefined}>
                <Icon name={key} />
                {text}
              </a>
            ))}
          </div>
        ))}
      </nav>
      <div className="ms-bottom">
        <a href="/my/profile">
          <i>{user.nickname.slice(0, 1)}</i>
          <div>
            {user.nickname}
            <span>{user.email}</span>
          </div>
        </a>
        <button disabled={busy} onClick={logout}>
          <Icon name="logout" />
          로그아웃
        </button>
      </div>
    </div>
  );
  return (
    <div className="ms-admin">
      <aside>{sidebar}</aside>
      <dialog
        ref={drawer}
        aria-label="관리자 탐색"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current?.close();
        }}
      >
        {sidebar}
      </dialog>
      <div className="ms-body">
        <div className="ms-bar">
          <button
            className="ms-mobile"
            aria-label="메뉴 열기"
            aria-haspopup="dialog"
            onClick={() => drawer.current?.showModal()}
          >
            <Icon name="menu" />
          </button>
          <span>{group}</span>
          <Icon name="arrow" />
          {title}
          <a href="/">
            <Icon name="store" />
            쇼핑몰 보기
          </a>
        </div>
        <main className={'account ms-content ms-' + mode}>
          <div className="ms-heading">
            <h1>{title}</h1>
            {mode === 'dashboard' && (
              <a className="ms-add" href="/admin/product">
                <Icon name="plus" />
                상품 등록
              </a>
            )}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}

type HistoryProps = { events: EventRow[]; actions: Record<string, string> };
export function Activity({ events, actions, compact = false }: HistoryProps & { compact?: boolean }) {
  return (
    <div className="ms-box">
      <div className="ms-caption">
        <h2>{compact ? '최근 활동' : '운영 이력'}</h2>
        {compact ? (
          <a href="/admin/audit">
            전체 보기 <Icon name="arrow" />
          </a>
        ) : (
          <span>최근 100건 · 한국 시간</span>
        )}
      </div>
      {!events.length && <p className="ms-none">기록된 활동이 없어요.</p>}
      {(compact ? events.slice(0, 5) : events).map((row) => (
        <div className="ms-event" key={row.id}>
          <i>
            <Icon
              name={
                row.action.startsWith('PRODUCT')
                  ? 'products'
                  : row.action.startsWith('STOCK')
                    ? 'inventory'
                    : 'profile'
              }
            />
          </i>
          <div>
            {actions[row.action] || row.action}
            <span>{row.actor ? '계정 #' + row.actor : '시스템'}</span>
          </div>
          <time dateTime={row.time}>
            {new Date(row.time).toLocaleString('ko-KR', {
              timeZone: 'Asia/Seoul',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })}
          </time>
        </div>
      ))}
    </div>
  );
}

export function Overview({
  data,
  members,
  pendingPayments,
  unshipped,
  openClaims,
  unanswered,
  events,
  actions,
}: HistoryProps & {
  data: Data;
  members: number;
  pendingPayments: number;
  unshipped: number;
  openClaims: number;
  unanswered: number;
}) {
  const active = data.products.filter((p) => p.status === 'ACTIVE');
  const saleIds = new Set(active.map((p) => p.id));
  const low = data.skus
    .filter((s) => s.stock <= 3 && saleIds.has(s.productId))
    .sort((a, b) => a.stock - b.stock);
  const metrics = [
    ['products', '전체 상품', data.products.length, '개', '/admin/products'],
    ['check', '판매 중', active.length, '개', '/admin/products?active=1'],
    ['warning', '재고 부족', low.length, '옵션', '/admin/inventory?low=1&active=1'],
    ['profile', '가입 회원', members, '명', null],
  ] as const;
  return (
    <>
      {pendingPayments > 0 && (
        <div className="ms-box ms-caption">
          <h2>결제 확인 필요 {pendingPayments}건</h2>
          <a href="/admin/reconciliation">
            거래 확인 <Icon name="arrow" />
          </a>
        </div>
      )}
      <div className="ms-box ms-caption">
        <a href="/admin/shipments?waiting=true">
          미발송 {unshipped ?? 0}건 <Icon name="arrow" />
        </a>
        <a href="/admin/claims">
          교환·반품 {openClaims ?? 0}건 <Icon name="arrow" />
        </a>
        <a href="/admin/inquiries">
          미답변 {unanswered ?? 0}건 <Icon name="arrow" />
        </a>
      </div>
      <div className="ms-metrics">
        {metrics.map(([icon, label, count, unit, href]) => {
          const value = (
            <>
              <div>
                <i>
                  <Icon name={icon} />
                </i>
                {label}
              </div>
              <div className="ms-number">
                {count.toLocaleString('ko-KR')}
                <span>{unit}</span>
              </div>
            </>
          );
          return href ? (
            <a key={icon} href={href}>
              {value}
            </a>
          ) : (
            <div key={icon}>{value}</div>
          );
        })}
      </div>
      <div className="ms-panels">
        <div className="ms-box">
          <div className="ms-caption">
            <h2>재고 확인</h2>
            <a href="/admin/inventory?low=1&active=1">
              전체 보기 <Icon name="arrow" />
            </a>
          </div>
          {!low.length ? (
            <div className="ms-empty">
              <i>
                <Icon name={data.products.length ? 'check' : 'products'} />
              </i>
              <h3>
                {data.products.length ? '재고가 부족한 판매 옵션이 없어요' : '아직 등록한 상품이 없어요'}
              </h3>
              <p>
                {data.products.length
                  ? '판매 중인 옵션의 재고가 3개 이하일 때 표시돼요.'
                  : '카테고리를 만들고 첫 상품을 등록해 보세요.'}
              </p>
              <a
                href={
                  data.products.length
                    ? '/admin/inventory'
                    : data.categories.length
                      ? '/admin/product'
                      : '/admin/categories'
                }
              >
                {data.products.length
                  ? '재고 관리'
                  : data.categories.length
                    ? '상품 등록하기'
                    : '카테고리 만들기'}
                <Icon name="arrow" />
              </a>
            </div>
          ) : (
            low.slice(0, 5).map((s) => (
              <a className="ms-event" key={s.id} href={'/admin/inventory?q=' + encodeURIComponent(s.code)}>
                <i>
                  <Icon name="products" />
                </i>
                <div>
                  {data.products.find((p) => p.id === s.productId)?.name}
                  <span>
                    {s.label} · {s.code}
                  </span>
                </div>
                <em>{s.stock ? s.stock + '개 남음' : '품절'}</em>
              </a>
            ))
          )}
        </div>
        <Activity compact events={events} actions={actions} />
      </div>
    </>
  );
}
