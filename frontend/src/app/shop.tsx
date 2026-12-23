'use client';
import { productImage } from './product-image';
import { useEffect, useRef, useState } from 'react';
import Orders, { type CustomerMode } from './orders';
import { request } from './shop-api';
import Mascot from './mascot';
import './shop.css';

import { Community, communityTitles, type CommunityMode, ProductCommunity } from './community';
type Mode = CommunityMode | CustomerMode | 'home' | 'products' | 'search' | 'product' | 'cart';
type Card = {
  id: number;
  name: string;
  category: string;
  series: string;
  imageKey: string | null;
  version: number;
  price: number;
  stock: number;
};
type Home = {
  banner: { title: string; subtitle: string };
  hero: Card | null;
  categories: string[];
  series: string[];
  featured: Card[];
};
type Listing = { items: Card[]; total: number };
type Policy = { fee: number; freeFrom: number };
type Detail = {
  product: Card;
  description: string;
  options: { id: number; price: number; label: string; stock: number }[];
  related: Card[];
  shipping: Policy;
};
type PickItem = { sku: number; quantity: number; price: number };
type Line = PickItem & {
  name: string;
  label: string;
  productId: number | null;
  imageKey: string | null;
  stock: number;
  previousPrice: number;
};
type Basket = { items: Line[]; shipping: Policy };

const won = (value: number) => value.toLocaleString('ko-KR') + '원';
const link = (id: number) => '/product?id=' + id;
const recentKey = 'makershop:search';
function recent(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(recentKey) || '[]');
    return Array.isArray(value) ? value.filter((x) => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}
function Art({ card }: { card: Card | null }) {
  return card?.imageKey ? <img src={productImage(card.imageKey)} alt={card.name} /> : <Mascot />;
}
function Grid({ items }: { items: Card[] }) {
  return (
    <div className="shop-grid">
      {items.map((p) => (
        <a href={link(p.id)} key={p.id}>
          <div className="tile-art">
            {p.imageKey ? (
              <img loading="lazy" alt={p.name} src={productImage(p.imageKey)} />
            ) : (
              <span>사진 준비 중</span>
            )}
            {!p.stock && <em>품절</em>}
          </div>
          <div className="eyebrow">{p.series || p.category}</div>
          <h3>{p.name}</h3>
          <span>{won(p.price)}~</span>
        </a>
      ))}
    </div>
  );
}
function Block({ title, items, href = '/products' }: { title: string; items: Card[]; href?: string }) {
  return (
    <div className="shop-block">
      <div className="shop-row">
        <h2>{title}</h2>
        <a href={href}>전체 보기 ↗</a>
      </div>
      {items.length ? <Grid items={items} /> : <p className="shop-empty">첫 컬렉션을 준비하고 있어요.</p>}
    </div>
  );
}
function Landing({ home, list }: { home: Home; list: Listing }) {
  return (
    <>
      <div className="shop-hero">
        <div>
          <div className="eyebrow">MAKERSHOP　/　MINI FIGURES</div>
          <h1>
            {home.banner.title}
            <span>.</span>
          </h1>
          <p>{home.banner.subtitle}</p>
          <a className="shop-btn" href={home.hero ? link(home.hero.id) : '/products'}>
            {home.hero ? '상품 보러 가기' : '피규어 둘러보기'}　→
          </a>
        </div>
        <div className="hero-art">
          <Art card={home.hero} />
        </div>
      </div>
      <div className="chips">
        <a href="/products">전체 상품</a>
        {home.categories.map((c) => (
          <a key={c} href={'/products?category=' + encodeURIComponent(c)}>
            {c}
          </a>
        ))}
      </div>
      {home.featured.length > 0 && <Block title="메이커샵 추천" items={home.featured} />}
      <Block title="새로 온 친구들" items={list.items.slice(0, 8)} />
      {home.series.length > 0 && (
        <div className="shop-block">
          <h2>시리즈별로 만나기</h2>
          <div className="collections">
            {home.series.map((s) => (
              <a key={s} href={'/products?series=' + encodeURIComponent(s)}>
                {s} ↗
              </a>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
function Browse({
  home,
  list,
  params,
  search,
}: {
  home: Home;
  list: Listing;
  params: URLSearchParams;
  search: boolean;
}) {
  const [history, setHistory] = useState(recent);
  const q = params.get('q') || '';
  const page = Number(params.get('page') || 1);
  const path = search ? '/search' : '/products';
  function url(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    return path + '?' + next;
  }
  return (
    <>
      <h1>{search ? '상품 검색' : '전체 상품'}</h1>
      <form
        className="shop-search"
        action="/search"
        onSubmit={(e) => {
          const term = String(new FormData(e.currentTarget).get('q')).trim();
          if (term)
            try {
              localStorage.setItem(
                recentKey,
                JSON.stringify([term, ...history.filter((h) => h !== term)].slice(0, 6)),
              );
            } catch {}
        }}
      >
        <input
          name="q"
          type="search"
          aria-label="상품명"
          placeholder="어떤 피규어를 찾고 있나요?"
          defaultValue={q}
          maxLength={120}
        />
        <button className="shop-btn">검색</button>
      </form>
      {search && history.length > 0 && (
        <div className="chips">
          최근 검색어
          {history.map((h) => (
            <a key={h} href={'/search?q=' + encodeURIComponent(h)}>
              {h}
            </a>
          ))}
          <button
            onClick={() => {
              setHistory([]);
              try {
                localStorage.removeItem(recentKey);
              } catch {}
            }}
          >
            기록 삭제
          </button>
        </div>
      )}
      <div className="shop-filters">
        {(
          [
            ['category', '전체 카테고리', home.categories],
            ['series', '전체 시리즈', home.series],
          ] as const
        ).map(([key, label, items]) => (
          <select
            key={key}
            aria-label={label}
            value={params.get(key) || ''}
            onChange={(e) => location.assign(url(key, e.target.value))}
          >
            <option value="">{label}</option>
            {items.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        ))}
        <label>
          <input
            type="checkbox"
            checked={params.get('available') === 'true'}
            onChange={(e) => location.assign(url('available', e.target.checked ? 'true' : ''))}
          />{' '}
          품절 제외
        </label>
        <select
          aria-label="정렬"
          value={params.get('sort') || 'new'}
          onChange={(e) => location.assign(url('sort', e.target.value))}
        >
          <option value="new">최신순</option>
          <option value="cheap">낮은 가격순</option>
          <option value="expensive">높은 가격순</option>
        </select>
      </div>
      <p>
        {q ? '‘' + q + '’ 검색 결과 · ' : ''}총 {list.total}개 상품
      </p>
      {list.items.length ? (
        <Grid items={list.items} />
      ) : (
        <div className="shop-empty">
          조건에 맞는 상품이 없어요. <a href="/products">전체 상품 보기</a>
        </div>
      )}
      {list.total > 12 && (
        <div className="shop-pages">
          {page > 1 && <a href={url('page', String(page - 1))}>← 이전</a>}
          {page} / {Math.ceil(list.total / 12)}
          {page * 12 < list.total && <a href={url('page', String(page + 1))}>다음 →</a>}
        </div>
      )}
    </>
  );
}

type Controls = {
  busy: boolean;
  run: (task: () => Promise<void>) => void;
  update: (b: Basket) => void;
  quote: (items: PickItem[]) => Promise<void>;
};
function Product({
  detail,
  busy,
  run,
  update,
  quote,
  member,
}: Controls & { member: boolean; detail: Detail }) {
  const { product: p, options, shipping } = detail;
  const [sku, setSku] = useState(options.find((o) => o.stock)?.id || options[0].id);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const zoom = useRef<HTMLDialogElement>(null);
  const selected = options.find((o) => o.id === sku)!;
  const pick = { sku, quantity: qty, price: selected.price };
  return (
    <>
      <div className="detail-grid">
        <button
          className="detail-art"
          disabled={!p.imageKey}
          onClick={() => zoom.current?.showModal()}
          aria-label="이미지 확대"
        >
          {p.imageKey ? (
            <>
              <Art card={p} />
              <span>확대 ＋</span>
            </>
          ) : (
            '사진 준비 중'
          )}
        </button>
        <dialog ref={zoom} onClick={() => zoom.current?.close()} aria-label="확대 이미지">
          <Art card={p} />
          <button>닫기 ×</button>
        </dialog>
        <div>
          <a className="eyebrow" href={'/products?category=' + encodeURIComponent(p.category)}>
            {p.category} / {p.series || '미니 피규어'}
          </a>
          <h1>{p.name}</h1>
          <h2>{won(selected.price)}</h2>
          <p className="shop-description">{detail.description}</p>
          <p>
            배송비 {shipping.fee ? won(shipping.fee) : '무료'}
            {shipping.freeFrom > 0 && shipping.fee > 0 ? ' · ' + won(shipping.freeFrom) + ' 이상 무료' : ''}
          </p>
          <label>
            옵션
            <select
              value={sku}
              onChange={(e) => {
                setSku(Number(e.target.value));
                setQty(1);
                setAdded(false);
              }}
            >
              {options.map((o) => (
                <option key={o.id} value={o.id} disabled={!o.stock}>
                  {o.label} · {won(o.price)}
                  {!o.stock && ' · 품절'}
                </option>
              ))}
            </select>
          </label>
          <div className="shop-row">
            <label>
              수량{' '}
              <input
                type="number"
                min="1"
                max={selected.stock}
                disabled={!selected.stock}
                value={qty || ''}
                onChange={(e) => {
                  setQty(Number(e.target.value));
                  setAdded(false);
                }}
              />
            </label>
            <h3>합계 {won(qty * selected.price)}</h3>
          </div>
          <div className="buy-actions">
            <button
              className="shop-btn secondary"
              disabled={busy || !Number.isInteger(qty) || qty < 1 || qty > selected.stock}
              onClick={() =>
                run(async () => {
                  update(await request<Basket>('cart/items', 'POST', pick));
                  setAdded(true);
                })
              }
            >
              장바구니 담기
            </button>
            <button
              className="shop-btn"
              disabled={busy || !Number.isInteger(qty) || qty < 1 || qty > selected.stock}
              onClick={() => run(() => quote([pick]))}
            >
              {selected.stock ? '바로 구매' : '품절'}
            </button>
          </div>
          {added && (
            <p role="status">
              장바구니에 담았어요. <a href="/cart">장바구니 보기 →</a>
            </p>
          )}
        </div>
      </div>
      <ProductCommunity id={p.id} member={member} />
      {detail.related.length > 0 && <Block title="함께 보면 좋은 친구들" items={detail.related} />}
    </>
  );
}

function CartThumbnail({ productId, name, imageKey }: Pick<Line, 'productId' | 'name' | 'imageKey'>) {
  const [failed, setFailed] = useState(false);
  const placeholder = (
    <svg
      aria-hidden="true"
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="9" cy="9" r="2" />
      <path d="m3 18 5-5 3 3 5-6 5 5" />
    </svg>
  );
  if (!productId) return <span className="cart-thumb">{placeholder}</span>;
  return (
    <a className="cart-thumb" href={link(productId)} aria-label={name + ' 상세 보기'}>
      {failed || !imageKey ? (
        placeholder
      ) : (
        <img src={productImage(imageKey)} alt="" loading="lazy" onError={() => setFailed(true)} />
      )}
    </a>
  );
}

function Cart({ basket, busy, run, update, quote, member }: Controls & { basket: Basket; member: boolean }) {
  const [off, setOff] = useState<number[]>([]);
  const eligible = basket.items.filter((row) => row.quantity <= row.stock);
  const chosen = eligible.filter((row) => !off.includes(row.sku));
  const total = chosen.reduce((sum, row) => sum + row.price * row.quantity, 0);
  const policy = basket.shipping;
  const fee = !total || (policy.freeFrom > 0 && total >= policy.freeFrom) ? 0 : policy.fee;
  return (
    <>
      <h1>장바구니</h1>
      {!member && (
        <p>
          <a href="/login?next=/cart">로그인</a>하면 회원 장바구니에 합쳐져요. 비회원 상품은 세션 만료 전까지
          보관돼요.
        </p>
      )}
      {!basket.items.length ? (
        <div className="shop-empty">
          장바구니가 비어 있어요. <a href="/products">상품 찾아보기 →</a>
        </div>
      ) : (
        <div className="cart-grid">
          <div>
            <label>
              <input
                type="checkbox"
                disabled={!eligible.length}
                checked={!!eligible.length && chosen.length === eligible.length}
                onChange={(e) => setOff(e.target.checked ? [] : eligible.map((x) => x.sku))}
              />{' '}
              전체 선택 ({chosen.length}/{basket.items.length})
            </label>
            {basket.items.map((row) => (
              <div className="cart-line" key={row.sku}>
                <input
                  type="checkbox"
                  aria-label={row.name + ' ' + row.label}
                  disabled={row.stock < row.quantity}
                  checked={chosen.includes(row)}
                  onChange={(e) =>
                    setOff(e.target.checked ? off.filter((x) => x !== row.sku) : [...off, row.sku])
                  }
                />
                <CartThumbnail imageKey={row.imageKey} productId={row.productId} name={row.name} />
                <div>
                  {row.productId ? <a href={link(row.productId)}>{row.name}</a> : row.name}
                  <p>
                    {row.label} · {row.productId ? won(row.price) : '구매 불가'}
                  </p>
                  {row.productId && row.price !== row.previousPrice && (
                    <p className="warn">
                      가격 변경: {won(row.previousPrice)} → {won(row.price)}
                    </p>
                  )}
                  {row.stock < row.quantity && (
                    <p className="warn">
                      {row.stock
                        ? '남은 수량 ' + row.stock + '개 · 수량을 줄여 주세요.'
                        : '현재 구매할 수 없어요.'}
                    </p>
                  )}
                  <form
                    key={row.quantity}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const quantity = Number(new FormData(e.currentTarget).get('quantity'));
                      run(async () =>
                        update(
                          await request<Basket>('cart/items', 'PUT', {
                            sku: row.sku,
                            price: row.price,
                            quantity,
                          }),
                        ),
                      );
                    }}
                  >
                    <input
                      type="number"
                      aria-label="수량"
                      name="quantity"
                      min="1"
                      max={row.stock}
                      defaultValue={row.quantity}
                      required
                      disabled={!row.stock}
                    />
                    <button disabled={busy || !row.stock}>수량 변경</button>
                  </form>
                </div>
                <div>
                  {row.productId && won(row.price * row.quantity)}
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => update(await request<Basket>('cart/items/' + row.sku, 'DELETE')))
                    }
                  >
                    삭제
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="shop-total">
            <h2>예상 결제 금액</h2>
            <p>
              상품 금액 <span>{won(total)}</span>
            </p>
            <p>
              배송비 <span>{won(fee)}</span>
            </p>
            {fee > 0 && policy.freeFrom > total && <p>{won(policy.freeFrom - total)} 더 담으면 무료 배송</p>}
            <h3>합계 {won(total + fee)}</h3>
            <button
              className="shop-btn"
              disabled={busy || !chosen.length}
              onClick={() => run(() => quote(chosen))}
            >
              선택 상품 주문 ({chosen.length})
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default function Shop({ mode }: { mode: Mode }) {
  const [home, setHome] = useState<Home>();
  const [listing, setListing] = useState<Listing>();
  const [detail, setDetail] = useState<Detail>();
  const [basket, setBasket] = useState<Basket>();
  const [role, setRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [customer, setCustomer] = useState<{ email: string; nickname: string } | null>();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const restore = (ev: PageTransitionEvent) => {
      if (ev.persisted) location.reload();
    };
    window.addEventListener('pageshow', restore);
    async function load() {
      const session = await request<{ user: { role: string; email: string; nickname: string } | null }>(
        'auth/session',
      );
      setCustomer(session.user);
      setRole(session.user?.role || '');
      const id = params.get('id');
      await Promise.all([
        request<Basket>('cart').then(setBasket),
        ['home', 'search', 'products'].includes(mode) && request<Home>('shop/home').then(setHome),
        mode === 'product' &&
          request<Detail>('shop/products/' + (id && /^\d+$/.test(id) ? id : '0')).then(setDetail),
        ['home', 'products', 'search'].includes(mode) &&
          request<Listing>('shop/products' + (mode === 'home' ? '' : location.search)).then(setListing),
      ]);
    }
    load().catch((e) => setError(e.message));
    return () => window.removeEventListener('pageshow', restore);
  }, [mode]);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
      window.scrollTo(0, 0);
      if (mode === 'cart')
        await request<Basket>('cart')
          .then(setBasket)
          .catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  async function quote(items: PickItem[]) {
    sessionStorage.setItem(
      'makershop:checkout',
      JSON.stringify({
        key: crypto.randomUUID(),
        items: items.map(({ sku, quantity, price }) => ({ sku, quantity, price })),
      }),
    );
    location.assign('/checkout');
  }
  const controls = { busy, run, quote, update: setBasket };
  const count = basket?.items.reduce((sum, x) => sum + x.quantity, 0) || 0;
  const cartBadge = count > 0 && (
    <span className="cart-badge" aria-hidden="true">
      {count > 99 ? '99+' : count}
    </span>
  );
  const account =
    role === 'ADMIN'
      ? '/admin'
      : role
        ? '/my'
        : mode === 'cart' || mode === 'checkout'
          ? '/login?next=/' + mode
          : '/login?next=/';
  const content =
    mode in communityTitles
      ? customer !== undefined && <Community mode={mode as CommunityMode} member={role === 'MEMBER'} />
      : mode === 'home'
        ? home && listing && <Landing home={home} list={listing} />
        : mode === 'product'
          ? detail && <Product detail={detail} member={role === 'MEMBER'} {...controls} />
          : mode === 'cart'
            ? basket && <Cart basket={basket} member={!!role} {...controls} />
            : mode !== 'products' && mode !== 'search'
              ? customer !== undefined && <Orders mode={mode as CustomerMode} user={customer} />
              : home &&
                listing && (
                  <Browse
                    home={home}
                    list={listing}
                    params={new URLSearchParams(location.search)}
                    search={mode === 'search'}
                  />
                );
  return (
    <main className="shop">
      <nav className="shop-top">
        <a className="shop-brand" href="/">
          <img src="/logo-96.png" alt="" width={34} height={34} style={{ borderRadius: "24%", height: "auto" }} />
          MakerShop
        </a>
        <div className="shop-tools">
          <a href="/products" aria-label="전체 상품" title="전체 상품">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </svg>
          </a>
          <a href="/search" aria-label="검색" title="검색">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="7.5" />
              <path d="m16 16 5.5 5.5" />
            </svg>
          </a>
          <a href="/cart" aria-label={`장바구니 상품 ${count}개`} title="장바구니">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 3h2.5l3 12h11.7L22 6H5.5" />
              <circle cx="9" cy="20" r="1.3" />
              <circle cx="18" cy="20" r="1.3" />
            </svg>
            {cartBadge}
          </a>
        </div>
        <a href={account}>{role === 'ADMIN' ? '관리자' : role ? '내 계정' : '로그인'}</a>
      </nav>
      <div className="shop-main">
        {error && (
          <p role="alert">
            {error} <button onClick={() => location.reload()}>다시 불러오기</button>
          </p>
        )}
        {content || (!error && <p role="status">불러오는 중…</p>)}
      </div>
      <footer>
        © MakerShop{' '}
        <a href={role ? '/my/orders' : '/guest-order'}>{role ? '주문 내역' : '비회원 주문 조회'}</a>{' '}
        <a href="/notices">공지사항</a> <a href="/faq">FAQ</a> <a href="/support">고객센터</a>{' '}
        <a href="/docs">프로젝트 문서 ↗</a>
        <a href="/policies">이용약관 · 개인정보</a>
      </footer>
      <nav className="shop-bottom">
        <a href="/">홈</a>
        <a href="/products">카테고리</a>
        <a href="/search">검색</a>
        <a href="/cart" className="mobile-cart" aria-label={`장바구니 상품 ${count}개`}>
          장바구니{cartBadge}
        </a>
        <a href={account}>MY</a>
      </nav>
    </main>
  );
}
