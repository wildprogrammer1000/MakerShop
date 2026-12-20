'use client';
import { useEffect, useState } from 'react';
import './catalog.css';

export const catalogTitles = {
  products: '상품 목록',
  product: '상품 편집',
  categories: '카테고리',
  inventory: '재고 관리',
};
export type CatalogMode = keyof typeof catalogTitles;
const states = { DRAFT: '임시저장', ACTIVE: '판매 중', STOPPED: '판매 중지' };
type Product = {
  id: number;
  name: string;
  categoryId: number;
  series: string;
  description: string;
  status: keyof typeof states;
  version: number;
  hasImage: boolean;
};
type Sku = {
  id: number;
  productId: number;
  label: string;
  code: string;
  price: number;
  stock: number;
  reserved: number;
  revision: number;
};
export type Data = { categories: { id: number; name: string }[]; products: Product[]; skus: Sku[] };
type Movement = { id: number; actor: number; previous: number; stock: number; reason: string; time: string };
const won = (n: number) => n.toLocaleString('ko-KR') + '원';
const photo = (p: Product) => '/api/admin/products/' + p.id + '/image?v=' + p.version;

export async function api<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const headers = new Headers();
  if (method !== 'GET') {
    const session = await fetch('/api/auth/session', { cache: 'no-store' });
    if (!session.ok) throw Error('로그인 상태를 확인해 주세요.');
    headers.set('X-CSRF-TOKEN', (await session.json()).csrf);
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch('/api/admin/' + path, {
    method,
    headers,
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const result = await res.json().catch(() => null);
  if (!res.ok)
    throw Error(
      result?.message ||
        ([401, 403].includes(res.status)
          ? '관리자 로그인이 필요해요. 다시 로그인해 주세요.'
          : '입력값을 확인해 주세요.'),
    );
  return result;
}

export default function Catalog({ mode }: { mode: CatalogMode }) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(false);
  const [low, setLow] = useState(false);
  const [category, setCategory] = useState(0);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setActive(params.get('active') === '1');
    setLow(params.get('low') === '1');
    setQuery(params.get('q') || '');
    setCategory(Number(params.get('category')) || 0);
    if (params.get('saved')) setNotice('상품을 저장했어요.');
    api<Data>('catalog')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
    } catch (e) {
      setError(e instanceof TypeError ? '네트워크 연결을 확인해 주세요.' : (e as Error).message);
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  }
  async function reload(message: string) {
    setData(await api<Data>('catalog'));
    setNotice(message);
  }
  useEffect(() => {
    if (!data || !['products', 'inventory'].includes(mode)) return;
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (active) params.set('active', '1');
    if (low) params.set('low', '1');
    if (category) params.set('category', String(category));
    history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : ''));
  }, [query, low, active, category, data, mode]);
  if (!data) return <p role={error ? 'alert' : 'status'}>{error || '상품 불러오는 중…'}</p>;
  const { products, categories, skus } = data;
  const id = new URLSearchParams(location.search).get('id');
  const current = products.find((p) => p.id === Number(id));
  const match = (...parts: string[]) => parts.join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const rows = products
    .filter((p) => !active || p.status === 'ACTIVE')
    .filter((p) => !category || p.categoryId === category)
    .map((p) => {
      const options = skus.filter((s) => s.productId === p.id);
      return {
        p,
        options: options.filter((s) => (!low || s.stock <= 3) && match(p.name, p.series, s.label, s.code)),
        all: options,
      };
    })
    .filter((row) => row.options.length);
  return (
    <div className="catalog">
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {mode === 'categories' ? (
        <>
          <form
            className="line"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const name = new FormData(form).get('name');
              run(async () => {
                await api('categories', 'POST', { name });
                form.reset();
                await reload('카테고리를 추가했어요.');
              });
            }}
          >
            <input
              name="name"
              aria-label="새 카테고리"
              placeholder="예: 동물 피규어"
              required
              maxLength={60}
            />
            <button disabled={busy}>추가</button>
          </form>
          {!categories.length && <p>첫 카테고리를 만들어 주세요.</p>}
          {categories.map((c) => (
            <form
              className="line"
              key={c.id + c.name}
              onSubmit={(e) => {
                e.preventDefault();
                const name = new FormData(e.currentTarget).get('name');
                run(async () => {
                  await api('categories/' + c.id, 'PUT', { name });
                  await reload('이름을 변경했어요.');
                });
              }}
            >
              <input aria-label={c.name} name="name" defaultValue={c.name} required maxLength={60} />
              <button disabled={busy}>저장</button>
              <button
                className="plain"
                type="button"
                disabled={busy || products.some((p) => p.categoryId === c.id)}
                onClick={() => {
                  if (confirm(c.name + ' 카테고리를 삭제할까요?'))
                    run(async () => {
                      await api('categories/' + c.id, 'DELETE');
                      await reload('삭제했어요.');
                    });
                }}
              >
                삭제
              </button>
            </form>
          ))}
          <p>상품에 연결된 카테고리는 삭제할 수 없어요. 시리즈는 상품 편집에서 지정해요.</p>
          <a href="/admin/product">상품 등록하기 ↗</a>
        </>
      ) : mode === 'product' ? (
        id && !current ? (
          <p>상품을 찾을 수 없어요.</p>
        ) : !categories.length ? (
          <a href="/admin/categories">먼저 카테고리를 추가해 주세요 →</a>
        ) : (
          <Editor data={data} product={current} busy={busy} run={run} />
        )
      ) : (
        <>
          <div className="line">
            <input
              placeholder="상품명, 시리즈, 옵션, SKU 검색"
              aria-label="검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label="카테고리"
              value={category}
              onChange={(e) => setCategory(Number(e.target.value))}
            >
              <option value={0}>전체 분류</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <label>
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> 판매 중
            </label>
            {mode === 'products' ? (
              <a className="cta" href="/admin/product">
                + 상품 등록
              </a>
            ) : (
              <label>
                <input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> 3개 이하
              </label>
            )}
          </div>
          <p>
            {rows.length}개 상품 · {rows.reduce((n, r) => n + r.options.length, 0)}개 옵션
          </p>
          {!rows.length && (
            <div className="blank">
              {products.length ? (
                '조건에 맞는 상품이 없어요.'
              ) : (
                <a href="/admin/product">첫 번째 미니 피규어 등록하기 →</a>
              )}
            </div>
          )}
          {rows.map(({ p, options, all }) =>
            mode === 'products' ? (
              <a className="product-row" key={p.id} href={'/admin/product?id=' + p.id}>
                {p.hasImage ? (
                  <img src={photo(p)} alt="" loading="lazy" />
                ) : (
                  <div className="placeholder">MS</div>
                )}
                <div>
                  <b>
                    {categories.find((c) => c.id === p.categoryId)?.name} · {p.series || '단일 상품'}
                  </b>
                  <h3>{p.name}</h3>
                  {won(Math.min(...all.map((s) => s.price)))}~ · 옵션 {all.length}개 · 재고{' '}
                  {all.reduce((n, s) => n + s.stock, 0)}개
                </div>
                <span>
                  {p.status === 'ACTIVE' && !all.some((s) => s.stock > (s.reserved || 0))
                    ? '품절'
                    : states[p.status]}{' '}
                  ↗
                </span>
              </a>
            ) : (
              options.map((s) => (
                <Stock key={s.id} sku={s} product={p} busy={busy} run={run} reload={reload} />
              ))
            ),
          )}
        </>
      )}
    </div>
  );
}

type Controls = { busy: boolean; run: (task: () => Promise<void>) => Promise<void> };
function Stock({
  sku,
  product,
  busy,
  run,
  reload,
}: Controls & { sku: Sku; product: Product; reload: (message: string) => Promise<void> }) {
  const [events, setEvents] = useState<Movement[]>([]);
  const [historyError, setHistoryError] = useState('');
  const path = 'inventory/' + sku.id;
  async function load() {
    setHistoryError('');
    try {
      setEvents(await api<Movement[]>(path));
    } catch (e) {
      setHistoryError((e as Error).message);
    }
  }
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>
        {product.name} · {sku.label} ({sku.code})　
        <b>
          {'실재고 ' +
            sku.stock +
            '개 · 예약 ' +
            (sku.reserved || 0) +
            '개 · 판매 가능 ' +
            (sku.stock - (sku.reserved || 0)) +
            '개'}
        </b>
      </summary>
      <form
        className="line"
        key={sku.revision}
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          const stock = Number(fields.get('stock'));
          const reason = String(fields.get('reason')).trim();
          if (stock === sku.stock) {
            setHistoryError('현재 수량과 달라야 조정할 수 있어요.');
            return;
          }
          if (
            !reason ||
            !confirm(
              product.name +
                ' / ' +
                sku.label +
                ' (' +
                sku.code +
                ')\n' +
                sku.stock +
                '개 → ' +
                stock +
                '개 · ' +
                reason +
                '\n재고를 변경할까요?',
            )
          )
            return;
          run(async () => {
            await api(path, 'POST', { stock, reason, revision: sku.revision });
            await reload('재고와 조정 사유를 저장했어요.');
            await load();
          });
        }}
      >
        <label>
          변경 후 수량
          <input
            name="stock"
            type="number"
            min={sku.reserved || 0}
            max={1000000}
            defaultValue={sku.stock}
            required
          />
        </label>
        <label>
          조정 사유
          <input name="reason" maxLength={200} required pattern=".*\S.*" placeholder="입고, 파손, 실사 등" />
        </label>
        <button disabled={busy}>조정</button>
      </form>
      <p>최근 이력 · 최대 100건</p>
      {historyError ? (
        <p role="alert">{historyError}</p>
      ) : events.length ? (
        events.map((m) => (
          <p key={m.id}>
            {m.previous} → {m.stock}개 · {m.reason} · 관리자 #{m.actor} ·{' '}
            {new Date(m.time).toLocaleString('ko-KR')}
          </p>
        ))
      ) : (
        <p>표시할 이력이 없어요.</p>
      )}
    </details>
  );
}

async function compress(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw Error('10MB 이하의 JPG, PNG, WebP를 선택해 주세요.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('이미지를 읽을 수 없어요.');
  });
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.72, 0.55, 0.38]) {
      const encoded = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (encoded.length <= 700000) return encoded;
    }
    throw Error('이미지 크기를 줄여 다시 시도해 주세요.');
  } finally {
    bitmap.close();
  }
}

const empty = () => ({ id: 0, label: '', code: '', price: 0, stock: 0, reserved: 0 });
function Editor({ data, product: p, busy, run }: Controls & { data: Data; product?: Product }) {
  const [name, setName] = useState(p?.name || '');
  const [categoryId, setCategory] = useState(p?.categoryId || data.categories[0].id);
  const [series, setSeries] = useState(p?.series || '');
  const [description, setDescription] = useState(p?.description || '');
  const [image, setImage] = useState<string>();
  const [options, setOptions] = useState(p ? data.skus.filter((s) => s.productId === p.id) : [empty()]);
  const [status, setStatus] = useState<Product['status']>(p?.status || 'DRAFT');
  const [preview, setPreview] = useState(false);
  const src = image ? 'data:image/jpeg;base64,' + image : p?.hasImage ? photo(p) : null;
  function change(index: number, patch: Partial<ReturnType<typeof empty>>) {
    setOptions(options.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }
  return (
    <>
      <div className="line">
        <b>
          {p ? '상품 #' + p.id : '새 상품'} / {states[status]}
        </b>
        <button className="plain" type="button" onClick={() => setPreview(!preview)}>
          {preview ? '← 편집으로' : '미리보기 ↗'}
        </button>
      </div>
      {preview ? (
        <div className="preview">
          {src ? <img src={src} alt={name} /> : <div className="placeholder">이미지 없음</div>}
          <div>
            <b>
              {data.categories.find((c) => c.id === categoryId)?.name} · {series}
            </b>
            <h2>{name || '상품명'}</h2>
            <p>{description}</p>
            {options.map((s, i) => (
              <div className="option" key={i}>
                {s.label || '옵션'} · {won(s.price)} · {s.stock ? s.stock + '개' : '품절'}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            if (
              status !== p?.status &&
              status !== 'DRAFT' &&
              !confirm(name + ' 상품을 ' + states[status] + ' 상태로 저장할까요?')
            )
              return;
            run(async () => {
              const variants = options.map((s) => ({
                id: s.id || null,
                code: s.code.trim(),
                label: s.label.trim(),
                price: s.price,
                initialStock: s.id ? 0 : s.stock,
              }));
              const id = await api<number>(p ? 'products/' + p.id : 'products', p ? 'PUT' : 'POST', {
                name: name.trim(),
                categoryId,
                series: series.trim(),
                description,
                status,
                image,
                version: p?.version || 0,
                variants,
              });
              location.replace('/admin/product?id=' + id + '&saved=1');
            });
          }}
        >
          <div className="panel">
            <div className="photo">
              {src ? <img src={src} alt="대표 이미지" /> : <div className="placeholder">대표 이미지</div>}
              <label>
                이미지 업로드
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) run(async () => setImage(await compress(file)));
                  }}
                />
                <p>JPG · PNG · WebP / 최대 10MB</p>
              </label>
            </div>
            <label>
              상품명
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={120}
                placeholder="예: 창가의 고양이"
              />
            </label>
            <div className="pair">
              <label>
                카테고리
                <select value={categoryId} onChange={(e) => setCategory(Number(e.target.value))}>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                시리즈 (선택)
                <input
                  list="series"
                  value={series}
                  onChange={(e) => setSeries(e.target.value)}
                  maxLength={80}
                  placeholder="시리즈 선택 또는 직접 입력"
                />
              </label>
              <datalist id="series">
                {Array.from(new Set(data.products.map((x) => x.series).filter(Boolean))).map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </div>
            <label>
              상품 설명
              <textarea
                rows={4}
                value={description}
                maxLength={4000}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </div>
          <div className="line">
            <h3>판매 옵션 · {options.length}</h3>
            <button
              type="button"
              className="plain"
              disabled={options.length >= 50}
              onClick={() => setOptions([...options, empty()])}
            >
              + 옵션 추가
            </button>
          </div>
          {options.map((s, i) => (
            <div className="panel" key={s.id || 'new' + i}>
              <div className="pair">
                <label>
                  옵션명
                  <input
                    required
                    value={s.label}
                    maxLength={80}
                    onChange={(e) => change(i, { label: e.target.value })}
                    placeholder="예: 치즈"
                  />
                </label>
                <label>
                  SKU 코드
                  <input
                    required
                    pattern="[A-Za-z0-9_\-]+"
                    title="영문, 숫자, 하이픈, 밑줄"
                    value={s.code}
                    maxLength={40}
                    onChange={(e) => change(i, { code: e.target.value })}
                    placeholder="CAT-01"
                  />
                </label>
                <label>
                  판매가 (원)
                  <input
                    required
                    type="number"
                    min={1}
                    max={100000000}
                    value={s.price || ''}
                    onChange={(e) => change(i, { price: Number(e.target.value) })}
                  />
                </label>
                {s.id ? (
                  <label>
                    현재 재고
                    <p>
                      {s.stock ? s.stock + '개' : '품절'} ·{' '}
                      <a href={'/admin/inventory?q=' + encodeURIComponent(s.code)}>재고 조정 ↗</a>
                    </p>
                  </label>
                ) : (
                  <label>
                    초기 재고
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      value={s.stock}
                      onChange={(e) => change(i, { stock: Number(e.target.value) })}
                    />
                  </label>
                )}
              </div>
              {!s.id && options.length > 1 && (
                <button
                  type="button"
                  className="plain"
                  onClick={() => setOptions(options.filter((_, index) => index !== i))}
                >
                  옵션 삭제
                </button>
              )}
            </div>
          ))}
          <label>
            판매 상태
            <select value={status} onChange={(e) => setStatus(e.target.value as Product['status'])}>
              {Object.entries(states).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <button disabled={busy}>{busy ? '처리 중…' : status === 'DRAFT' ? '임시저장' : '상품 저장'}</button>
        </form>
      )}
    </>
  );
}
