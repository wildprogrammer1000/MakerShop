'use client';
import { useEffect, useState } from 'react';
import { api, type Data } from './catalog';

type Display = { banner: { title: string; subtitle: string; productId: number | null }; featured: number[] };
type Policy = { fee: number; freeFrom: number };
export default function StoreSettings({ mode }: { mode: 'display' | 'settings' }) {
  const [display, setDisplay] = useState<Display>();
  const [catalog, setCatalog] = useState<Data>();
  const [shipping, setShipping] = useState<Policy>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const load =
      mode === 'display'
        ? Promise.all([api<Display>('display'), api<Data>('catalog')]).then(([view, data]) => {
            setCatalog(data);
            setDisplay(view);
          })
        : api<Policy>('settings').then(setShipping);
    load.catch((e) => setError(e.message));
  }, [mode]);
  const active = catalog?.products.filter((p) => p.status === 'ACTIVE') || [];
  function reorder(i: number, step: number) {
    if (!display) return;
    const ids = [...display.featured];
    ids.splice(i + step, 0, ...ids.splice(i, 1));
    setDisplay({ ...display, featured: ids });
  }
  return (
    <div className="catalog">
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!display && !shipping && !error && <p>불러오는 중…</p>}
      {(display || shipping) && (
        <form
          onChange={() => setNotice('')}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            setError('');
            setNotice('');
            try {
              await api(
                mode,
                'PUT',
                display
                  ? {
                      banner: {
                        title: String(f.get('title')).trim(),
                        subtitle: f.get('subtitle'),
                        productId: Number(f.get('productId')) || null,
                      },
                      featured: display.featured,
                    }
                  : { fee: Number(f.get('fee')), freeFrom: Number(f.get('freeFrom')) },
              );
              setNotice('저장했어요. 쇼핑몰에서 변경 내용을 확인해 주세요.');
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
              window.scrollTo(0, 0);
            }
          }}
        >
          {display && (
            <>
              <label>
                메인 배너 제목
                <input name="title" maxLength={60} required defaultValue={display.banner.title} />
              </label>
              <label>
                소개 문구
                <input name="subtitle" maxLength={120} defaultValue={display.banner.subtitle} />
              </label>
              <label>
                배너 이미지 및 연결 상품
                <select name="productId" defaultValue={display.banner.productId || ''}>
                  <option value="">기본 일러스트 · 전체 상품</option>
                  {active.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} #{p.id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                추천 상품 · 최대 24개
                <select
                  value=""
                  disabled={display.featured.length >= 24}
                  onChange={(e) =>
                    setDisplay({ ...display, featured: [...display.featured, Number(e.target.value)] })
                  }
                >
                  <option value="" disabled>
                    판매 중인 상품 선택
                  </option>
                  {active
                    .filter((p) => !display.featured.includes(p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} #{p.id}
                      </option>
                    ))}
                </select>
              </label>
              {display.featured.map((id, i) => (
                <div key={id} className="line">
                  {i + 1}. {active.find((p) => p.id === id)?.name || '판매 중지 · 목록에서 제거 필요'} #{id}
                  <button
                    type="button"
                    className="plain"
                    disabled={!i}
                    onClick={() => {
                      setNotice('');
                      reorder(i, -1);
                    }}
                  >
                    위로
                  </button>
                  <button
                    type="button"
                    className="plain"
                    disabled={i === display.featured.length - 1}
                    onClick={() => {
                      setNotice('');
                      reorder(i, 1);
                    }}
                  >
                    아래로
                  </button>
                  <button
                    type="button"
                    className="plain"
                    onClick={() => {
                      setNotice('');
                      setDisplay({ ...display, featured: display.featured.filter((x) => x !== id) });
                    }}
                  >
                    제외
                  </button>
                </div>
              ))}
            </>
          )}
          {shipping && (
            <>
              <label>
                기본 배송비 (원)
                <input name="fee" type="number" min="0" max="1000000" required defaultValue={shipping.fee} />
              </label>
              <label>
                무료 배송 기준 금액 (원)
                <input
                  name="freeFrom"
                  type="number"
                  min="0"
                  max="100000000"
                  required
                  defaultValue={shipping.freeFrom}
                />
              </label>
              <p>
                기준 금액 이상이면 무료 배송이에요. 조건을 사용하지 않으려면 기준을 0원으로, 항상 무료로
                배송하려면 기본 배송비를 0원으로 설정하세요.
              </p>
            </>
          )}
          <button disabled={busy}>{busy ? '저장 중…' : '설정 저장'}</button>
        </form>
      )}
    </div>
  );
}
