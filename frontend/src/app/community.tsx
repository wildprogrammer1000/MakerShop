'use client';
import { useEffect, useState, useRef, type ReactNode } from 'react';
import { request } from './shop-api';
import { productImage } from './product-image';
import { compress } from './compress';
import './community.css';
import './orders.css';

type Coupon = { id: number; title: string; amount: number; minimum: number; expires: string; state: string };
type Entry = { delta: number; reason: string; created: string; expires?: string };
export type Wallet = { balance: number; coupons: Coupon[]; entries: Entry[] };
type Wish = { id: number; name: string; imageKey?: string; active: boolean };
type Purchase = { number: string; sku: number; name: string; label: string };
type Review = {
  id: number;
  product: number;
  name: string;
  label: string;
  stars: number;
  body: string;
  author: string;
  photo: string;
  hidden: boolean;
  created: string;
};
type Reviews = { reviews: Review[]; eligible: Purchase[] };
type Post = { id: number; kind: string; title: string; body: string; published: boolean; updated: string };
type Customer = {
  id: number;
  nickname: string;
  email: string;
  orders: number;
  balance: number;
  suspended: boolean;
  created: string;
};
const won = (n: number) => n.toLocaleString('ko-KR') + '원';
const day = (d: string) => d.slice(0, 10);
const text = (d: FormData, key: string) => String(d.get(key) || '').trim();
const num = (d: FormData, key: string) => Number(d.get(key));
export function useData<T>(path: string) {
  const [data, set] = useState<T>(),
    [error, fail] = useState('');
  useEffect(() => {
    let active = true;
    if (path)
      request<T>(path)
        .then((x) => {
          if (active) set(x);
        })
        .catch((e) => {
          if (active) fail(e.message);
        });
    return () => {
      active = false;
    };
  }, [path]);
  return { data, error };
}
function Action({
  path,
  label,
  method = 'POST',
  children,
  body,
  confirmText,
}: {
  path: string;
  label: string;
  method?: string;
  children?: ReactNode;
  body?: (d: FormData, key: string) => unknown;
  confirmText?: string;
}) {
  const [error, fail] = useState(''),
    [busy, set] = useState(false);
  const key = useRef('');
  return (
    <form
      className="community-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || (confirmText && !confirm(confirmText))) return;
        const d = new FormData(e.currentTarget);
        set(true);
        fail('');
        try {
          key.current ||= crypto.randomUUID();
          await request(path, method, body ? await body(d, key.current) : {});
          location.reload();
        } catch (e) {
          fail((e as Error).message);
          set(false);
        }
      }}
    >
      {children}
      <button disabled={busy}>{busy ? '처리 중…' : label}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
function reviewBody(r: Review) {
  return (
    <>
      <strong>
        {r.name} · {r.label}
      </strong>
      <p>
        {'★'.repeat(r.stars)} · {r.author} · 구매 인증 · {day(r.created)}
      </p>
      <p>{r.body}</p>
      {r.photo && (
        <a href={productImage(r.photo)} target="_blank" rel="noreferrer">
          <img className="review-photo" src={productImage(r.photo)} alt="구매 후기 사진" />
        </a>
      )}
    </>
  );
}
function Write({ item, r }: { item?: Purchase; r?: Review }) {
  return (
    <Action
      path={'me/reviews' + (r ? '/' + r.id : '')}
      method={r ? 'PUT' : 'POST'}
      label={r ? '수정 저장' : '리뷰 등록'}
      body={async (d) => {
        const file = d.get('photo') as File;
        return {
          number: item?.number,
          sku: item?.sku,
          stars: num(d, 'stars'),
          body: text(d, 'body'),
          photo: file.size ? await compress(file) : null,
          clear: !file.size && d.has('clear'),
        };
      }}
    >
      <label>
        별점
        <select name="stars" defaultValue={r?.stars || 5}>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {'★'.repeat(n)} ({n}점)
            </option>
          ))}
        </select>
      </label>
      <label>
        구매 후기
        <textarea name="body" maxLength={1000} required defaultValue={r?.body} />
      </label>
      <label>
        사진 첨부 (선택 · 최대 10MB)
        <input type="file" accept="image/jpeg,image/png,image/webp" name="photo" />
      </label>
      {r?.photo && (
        <label>
          <input type="checkbox" name="clear" /> 기존 사진 삭제
        </label>
      )}
    </Action>
  );
}
export function ProductCommunity({ id, member }: { id: number; member: boolean }) {
  const { data: w, error: wishError } = useData<Wish[]>(member ? 'me/wishlist' : '');
  const { data: reviews, error } = useData<Review[]>('shop/products/' + id + '/reviews');
  const saved = w?.some((i) => i.id === id);
  const [changed, set] = useState<boolean>(),
    [message, fail] = useState(''),
    [busy, working] = useState(false);
  const active = changed ?? saved;
  return (
    <section className="community product-community">
      <div className="order-row">
        <h2>구매 후기 {reviews?.length ?? 0}</h2>
        <button
          className="shop-btn"
          aria-pressed={!!active}
          disabled={busy || (member && !w)}
          onClick={async () => {
            if (!member) {
              location.assign('/login?next=' + encodeURIComponent('/product?id=' + id));
              return;
            }
            working(true);
            try {
              await request('me/wishlist/' + id, active ? 'DELETE' : 'PUT', {});
              set(!active);
            } catch (e) {
              fail((e as Error).message);
            } finally {
              working(false);
            }
          }}
        >
          {active ? '♥ 찜 해제' : '♡ 찜하기'}
        </button>
      </div>
      {(error || message || wishError) && <p role="alert">{error || message || wishError}</p>}
      {reviews?.length === 0 && <p>아직 등록된 구매 후기가 없습니다.</p>}
      {reviews?.map((r) => (
        <article className="order-card" key={r.id}>
          {reviewBody(r)}
        </article>
      ))}
      {member && <a href="/reviews">내 구매 후기 작성하기 →</a>}
    </section>
  );
}
function WalletView({ wallet: w }: { wallet: Wallet }) {
  return (
    <>
      <h2>적립금 {won(w.balance)}</h2>
      <p>
        배송 완료 시 할인 후 상품 금액의 1%가 적립됩니다. 지급일로부터 365일간 유효하며 반품 시 구매 적립금이
        회수됩니다. 이미 사용한 경우 잔액이 음수가 될 수 있어요.
      </p>
      <h2>보유 쿠폰</h2>
      <p>
        주문당 한 장을 사용할 수 있어요. 취소 또는 전체 반품 시 유효기간이 남은 쿠폰을 다시 사용할 수
        있습니다.
      </p>
      {!w.coupons.length && <p>지급된 쿠폰이 없습니다.</p>}
      {w.coupons.map((c) => (
        <div className="order-card" key={c.id}>
          <b>
            {c.title} · {won(c.amount)} 할인
          </b>
          <p>
            {won(c.minimum)} 이상 · {c.expires}까지 ·{' '}
            {c.state === 'AVAILABLE' ? '사용 가능' : c.state === 'USED' ? '사용·예약' : '기간 만료'}
          </p>
        </div>
      ))}
      <h2>적립금 내역</h2>
      {!w.entries.length && <p>적립금 내역이 없습니다.</p>}
      {w.entries.map((e, i) => (
        <div className="order-card order-row" key={i}>
          <div>
            {e.reason}
            <p>
              {day(e.created)} {e.expires && ' · 만료 ' + day(e.expires)}
            </p>
          </div>
          <b>
            {e.delta > 0 ? '+' : ''}
            {won(e.delta)}
          </b>
        </div>
      ))}
    </>
  );
}
export const communityTitles = {
  my: '마이페이지',
  wishlist: '찜한 상품',
  reviews: '내 구매 후기',
  benefits: '쿠폰·적립금',
  notices: '공지사항',
  faq: '자주 묻는 질문',
};
export type CommunityMode = keyof typeof communityTitles;
export function Community({ mode, member }: { mode: CommunityMode; member: boolean }) {
  const pub = mode === 'faq' || mode === 'notices';
  const home = mode === 'my';
  const wallet = useData<Wallet>(member && (home || mode === 'benefits') ? 'me/benefits' : '');
  const wishes = useData<Wish[]>(member && (home || mode === 'wishlist') ? 'me/wishlist' : '');
  const reviews = useData<Reviews>(member && (home || mode === 'reviews') ? 'me/reviews' : '');
  const posts = useData<Post[]>(pub ? 'shop/content' : '');
  const orders = useData<{ number: string; total: number; created: string }[]>(
    home && member ? 'me/orders?page=1' : '',
  );
  const error = wallet.error || wishes.error || reviews.error || posts.error || orders.error;
  const list = posts.data?.filter((p) => p.kind === (mode === 'faq' ? 'FAQ' : 'NOTICE'));
  if (!pub && !member)
    return (
      <div className="order-card">
        <p>회원 로그인 후 이용할 수 있습니다.</p>
        <a href={'/login?next=/' + mode}>로그인 →</a>
      </div>
    );
  return (
    <div className="community order-page">
      <h1>{communityTitles[mode]}</h1>
      <nav className="order-links">
        {pub ? (
          <>
            <a href="/support">고객센터</a>
            <a href="/notices">공지사항</a>
            <a href="/faq">FAQ</a>
          </>
        ) : (
          <>
            <a href="/my">마이페이지</a>
            <a href="/my/orders">주문 내역</a>
            <a href="/wishlist">찜</a>
            <a href="/reviews">구매 후기</a>
            <a href="/benefits">쿠폰·적립금</a>
            <a href="/my/profile">내 계정</a>
            <a href="/my/addresses">배송지</a>
          </>
        )}
      </nav>
      {error && <p role="alert">{error}</p>}
      {home && wallet.data && (
        <>
          <div className="order-fields">
            {[
              ['/wishlist', '찜한 상품', wishes.data?.length ?? 0],
              ['/reviews', '작성 가능한 후기', reviews.data?.eligible.length ?? 0],
              [
                '/benefits',
                '사용 가능 쿠폰',
                wallet.data.coupons.filter((c) => c.state === 'AVAILABLE').length,
              ],
              ['/benefits', '적립금', won(wallet.data.balance)],
            ].map(([href, label, count]) => (
              <a className="order-card" href={String(href)} key={label}>
                {label}
                <strong>{count}</strong>
              </a>
            ))}
          </div>
          <h2>최근 주문</h2>
          {orders.data?.length === 0 && <p>주문 내역이 없습니다.</p>}
          {orders.data?.slice(0, 3).map((o) => (
            <a className="order-card" key={o.number} href={'/order?id=' + o.number}>
              {day(o.created)} · {won(o.total)}　주문 상세 →
            </a>
          ))}
        </>
      )}
      {mode === 'benefits' && wallet.data && <WalletView wallet={wallet.data} />}
      {mode === 'wishlist' && (
        <>
          {wishes.data?.length === 0 && <a href="/products">찜한 상품이 없어요. 전체 상품 보기 →</a>}
          {wishes.data?.map((w) => (
            <article className="order-card order-row wish" key={w.id}>
              {w.imageKey && <img width={80} height={80} src={productImage(w.imageKey)} alt="" />}
              {w.active ? <a href={'/product?id=' + w.id}>{w.name} →</a> : <span>{w.name} · 판매 중지</span>}
              <Action path={'me/wishlist/' + w.id} method="DELETE" label="찜 해제" />
            </article>
          ))}
        </>
      )}
      {mode === 'reviews' && reviews.data && (
        <>
          <h2>작성 가능한 후기</h2>
          {!reviews.data.eligible.length && <p>수령 확인 후 후기를 작성할 수 있어요.</p>}
          {reviews.data.eligible.map((i) => (
            <details className="order-card" key={i.number + i.sku}>
              <summary>
                {i.name} · {i.label} · 주문 {i.number.slice(-8)}　후기 작성
              </summary>
              <Write item={i} />
            </details>
          ))}
          <h2>작성한 후기</h2>
          {reviews.data.reviews.map((r) => (
            <article className="order-card" key={r.id}>
              {reviewBody(r)}
              {r.hidden && <b>관리자 숨김</b>}
              <details>
                <summary>후기 수정</summary>
                <Write r={r} />
              </details>
              <Action
                method="DELETE"
                label="삭제"
                path={'me/reviews/' + r.id}
                confirmText="후기를 삭제할까요?"
              />
            </article>
          ))}
        </>
      )}
      {list?.length === 0 && <p>등록된 글이 없습니다.</p>}
      {list?.map((p) => (
        <details className="order-card" key={p.id}>
          <summary>
            {p.title} · {day(p.updated)}
          </summary>
          <p>{p.body}</p>
        </details>
      ))}
    </div>
  );
}

export function Google({ profile = false }: { profile?: boolean }) {
  const { data } = useData<{ enabled: boolean; linked: boolean; email: string }>('auth/google');
  const [err, fail] = useState('');
  if (!data?.enabled) return null;
  const result = new URLSearchParams(location.search).get('google');
  if (profile && data.linked) return <p>Google 계정 연결됨</p>;
  if (result === 'join' && data.email && !profile)
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          try {
            await request('auth/google/join', 'POST', {
              nickname: text(d, 'nickname'),
              password: d.get('password'),
              terms: d.has('terms'),
              privacy: d.has('privacy'),
            });
            location.replace('/my');
          } catch (e) {
            fail((e as Error).message);
          }
        }}
      >
        <h2>Google로 회원가입</h2>
        <p>{data.email}</p>
        <label>
          닉네임
          <input required name="nickname" maxLength={40} />
        </label>
        <label>
          계정 관리용 비밀번호 (8자 이상)
          <input
            type="password"
            autoComplete="new-password"
            required
            name="password"
            minLength={8}
            maxLength={72}
          />
        </label>
        <label>
          <input type="checkbox" name="terms" required />
          <a href="/policies#terms" target="_blank">
            이용약관
          </a>{' '}
          동의
        </label>
        <label>
          <input type="checkbox" name="privacy" required />
          <a href="/policies#privacy" target="_blank">
            개인정보 수집·이용
          </a>{' '}
          동의
        </label>
        <button>Google 가입 완료</button>
        {err && <p role="alert">{err}</p>}
      </form>
    );
  return (
    <>
      {result === 'existing' && <p>기존 이메일로 로그인한 뒤 내 계정에서 Google을 연결해 주세요.</p>}
      {result === 'failed' && <p>인증이 완료되지 않았습니다. 계정과 이메일을 확인해 주세요.</p>}
      <button
        type="button"
        className="plain"
        onClick={async () => {
          try {
            const r = await request<{ url: string }>('auth/google', 'POST', {});
            location.assign(r.url);
          } catch (e) {
            fail((e as Error).message);
          }
        }}
      >
        {profile ? 'Google 계정 연결' : 'Google로 로그인'}
      </button>
      {err && <p role="alert">{err}</p>}
    </>
  );
}

function Editor({ p }: { p?: Post }) {
  return (
    <Action
      path={'admin/content' + (p ? '/' + p.id : '')}
      method={p ? 'PUT' : 'POST'}
      label={p ? '변경 저장' : '등록'}
      body={(d) => ({
        kind: text(d, 'kind'),
        title: text(d, 'title'),
        body: text(d, 'body'),
        published: d.has('published'),
      })}
    >
      <label>
        구분
        <select name="kind" defaultValue={p?.kind}>
          <option value="NOTICE">공지사항</option>
          <option value="FAQ">FAQ</option>
        </select>
      </label>
      <label>
        제목
        <input required name="title" maxLength={120} defaultValue={p?.title} />
      </label>
      <label>
        내용
        <textarea name="body" maxLength={5000} required defaultValue={p?.body} />
      </label>
      <label>
        <input type="checkbox" name="published" defaultChecked={p?.published} /> 공개
      </label>
    </Action>
  );
}
function MemberInfo({ u }: { u: Customer }) {
  const { data, error } = useData<Wallet>('admin/members/' + u.id + '/benefits');
  return (
    <>
      <p>
        가입일 {day(u.created)} · 주문 {u.orders}건
      </p>
      <Action
        path={'admin/members/' + u.id}
        method="PUT"
        label={u.suspended ? '정지 해제' : '이용 정지'}
        confirmText={u.email + ' 회원 상태를 변경하고 기존 로그인을 만료할까요?'}
        body={() => ({ value: !u.suspended })}
      />
      <Action
        path={'admin/members/' + u.id + '/points'}
        label="적립금 조정"
        confirmText={u.email + ' 회원의 적립금을 조정할까요?'}
        body={(d, key) => ({ key, delta: num(d, 'delta'), reason: text(d, 'reason') })}
      >
        <label>
          조정액 (차감은 음수)
          <input required type="number" min={-10000000} max={10000000} name="delta" />
        </label>
        <label>
          사유 (회원 공개)
          <input required maxLength={100} name="reason" />
        </label>
      </Action>
      {error && <p role="alert">{error}</p>}
      {data && <WalletView wallet={data} />}
    </>
  );
}
function Issue({ id }: { id: number }) {
  const [owner, set] = useState(''),
    [err, fail] = useState('');
  return (
    <form
      className="community-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!confirm('회원 #' + owner + '에게 지급할까요?')) return;
        try {
          await request('admin/promotions/' + id + '/issue/' + owner, 'POST', {});
          location.reload();
        } catch (e) {
          fail((e as Error).message);
        }
      }}
    >
      <label>
        지급 대상 회원 번호
        <input type="number" required min={1} value={owner} onChange={(e) => set(e.target.value)} />
      </label>
      <button>쿠폰 지급</button>
      {err && <p role="alert">{err}</p>}
    </form>
  );
}
export function CommunityAdmin({ mode }: { mode: 'members' | 'reviews' | 'promotions' | 'content' }) {
  const [query, set] = useState<string>(),
    [selected, select] = useState<number>();
  useEffect(() => set(location.search), []);
  const path = query === undefined ? '' : 'admin/' + mode + query;
  const { data, error } = useData<Array<Customer | Review | Post | Coupon>>(path);
  const params = new URLSearchParams(query);
  const page = Number(params.get('page')) || 1;
  const paged = mode === 'members' || mode === 'reviews';
  const link = (n: number) => {
    params.set('page', String(n));
    return '?' + params;
  };
  return (
    <div className="order-page community">
      {mode === 'members' && (
        <form className="community-form" key={query}>
          <label>
            회원 번호·이메일·닉네임
            <input name="q" defaultValue={params.get('q') || ''} maxLength={254} />
          </label>
          <button>검색</button>
        </form>
      )}
      {mode === 'reviews' && (
        <form className="community-form">
          <button>새로고침</button>
        </form>
      )}
      {mode === 'content' && (
        <div className="order-card">
          <h2>새 글</h2>
          <Editor />
        </div>
      )}
      {mode === 'promotions' && (
        <div className="order-card">
          <h2>할인 쿠폰 만들기</h2>
          <Action
            path="admin/promotions"
            label="쿠폰 생성"
            body={(d) => ({
              title: text(d, 'title'),
              amount: num(d, 'amount'),
              minimum: num(d, 'minimum'),
              expires: text(d, 'expires'),
            })}
          >
            <label>
              쿠폰명
              <input name="title" required maxLength={80} />
            </label>
            <div className="order-fields">
              <label>
                할인 금액
                <input name="amount" type="number" min={1} max={100000000} required />
              </label>
              <label>
                최소 상품 금액
                <input name="minimum" type="number" min={0} max={100000000} defaultValue={0} required />
              </label>
            </div>
            <label>
              만료일 (한국 시간)
              <input name="expires" type="date" required />
            </label>
          </Action>
          <a href="/admin/members">회원 번호 확인 →</a>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {data?.length === 0 && <p>등록된 내역이 없습니다.</p>}
      {mode === 'members' &&
        (data as Customer[])?.slice(0, 20).map((u) => (
          <article key={u.id} className="order-card">
            <strong>
              #{u.id} · {u.nickname} · {u.suspended ? '이용 정지' : '정상'}
            </strong>
            <p>
              {u.email} · {won(u.balance)}
            </p>
            <button
              className="plain"
              aria-expanded={selected === u.id}
              onClick={() => select(selected === u.id ? undefined : u.id)}
            >
              {selected === u.id ? '닫기' : '회원 상세'}
            </button>
            {selected === u.id && <MemberInfo key={u.id} u={u} />}
          </article>
        ))}
      {mode === 'reviews' &&
        (data as Review[])?.slice(0, 20).map((r) => (
          <article className="order-card" key={r.id}>
            {reviewBody(r)}
            <Action
              path={'admin/reviews/' + r.id}
              method="PUT"
              body={() => ({ value: !r.hidden })}
              label={r.hidden ? '다시 공개' : '숨기기'}
            />
          </article>
        ))}
      {mode === 'promotions' &&
        (data as Coupon[])?.map((c) => (
          <article className="order-card" key={c.id}>
            <strong>
              {c.title} · {won(c.amount)} 할인
            </strong>
            <p>
              {won(c.minimum)} 이상 · {c.expires}까지 · {c.state}
            </p>
            <Issue id={c.id} />
          </article>
        ))}
      {mode === 'content' &&
        (data as Post[])?.map((p) => (
          <article className="order-card" key={p.id}>
            <strong>
              {p.kind === 'FAQ' ? 'FAQ' : '공지'} · {p.title} · {p.published ? '공개' : '비공개'}
            </strong>
            <details>
              <summary>수정</summary>
              <Editor p={p} />
            </details>
            <Action
              method="DELETE"
              path={'admin/content/' + p.id}
              confirmText="글을 삭제할까요?"
              label="삭제"
            />
          </article>
        ))}
      {paged && (
        <nav className="order-links">
          {page > 1 && <a href={link(page - 1)}>이전</a>}
          {data && data.length > 20 && <a href={link(page + 1)}>다음</a>}
        </nav>
      )}
    </div>
  );
}
