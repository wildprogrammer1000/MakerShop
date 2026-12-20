export async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  order?: { key: string; email?: string },
): Promise<T> {
  const headers = new Headers();
  if (method !== 'GET') {
    const session = await request<{ csrf: string; user: { email: string } | null }>('auth/session');
    if (order) {
      if (session.user?.email !== order.email)
        throw Error('로그인 상태가 변경됐어요. 주문서를 다시 열어 주세요.');
      headers.set('Idempotency-Key', order.key);
    }
    headers.set('X-CSRF-TOKEN', session.csrf);
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch('/api/' + path, {
    cache: 'no-store',
    method,
    headers,
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null)
    throw Error(data?.message || '요청을 처리하지 못했어요. 새로고침 후 다시 시도해 주세요.');
  return data;
}
