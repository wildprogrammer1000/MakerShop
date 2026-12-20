import docs from '../../generated.json';
import rawSpec from '../../../public/openapi.json';
import './docs.css';

export const metadata = {
  title: '프로젝트 문서 · MakerShop',
  description: '메이커샵의 시스템 구조, 아키텍처 결정 기록, API 명세와 데이터 모델',
};

type Column = {
  tableName: string; field: string; dataType: string; nullable: string; keyType: string;
  extra: string; parentTable: string | null; parentField: string | null;
};
type Operation = {
  summary?: string; description?: string; operationId?: string;
  parameters?: unknown[]; requestBody?: unknown; responses: Record<string, unknown>;
};
type PathItem = Record<string, Operation> & { parameters?: unknown[] };
type Schema = { properties?: Record<string, { example?: unknown }> };
const spec = rawSpec as {
  openapi: string; paths: Record<string, PathItem>; components?: { schemas?: Record<string, Schema> };
};
const paths = spec.paths;
function example(response: unknown) {
  const body = response as { content?: Record<string, { schema?: { $ref?: string } }> };
  const ref = Object.values(body.content ?? {})[0]?.schema?.$ref;
  const fields = ref && spec.components?.schemas?.[ref.split('/').pop()!]?.properties;
  if (!fields || !Object.values(fields).some(field => field.example !== undefined)) return null;
  return json(Object.fromEntries(Object.entries(fields).map(([key,field]) => [key, field.example])));
}
const operations = Object.entries(paths).flatMap(([path, item]) =>
  Object.entries(item).filter(([key]) => /^(get|post|put|patch|delete|options|head|trace)$/.test(key))
    .map(([method, operation]) => ({path, method, op: operation as Operation, shared: item.parameters})));
const tables = new Map<string, Column[]>();
for (const col of docs.schema as Column[]) {
  if (!tables.has(col.tableName)) tables.set(col.tableName, []);
  tables.get(col.tableName)!.push(col);
}
type Decision = {
  id: string; title: string; context: string; decision: string; tradeoff: string;
  sources: string[]; verified?: boolean; commit?: string;
};
const sections = [['architecture','다이어그램'],['adr','ADR'],['api','API 설계서'],['model','데이터 모델'],['history','변경 이력']];
const repo = 'https://github.com/wildprogrammer1000/MakerShop';
const names: Record<string,string> = { web: 'Next.js · Nginx', api: 'Spring Boot', db: 'MariaDB' };
const json = (value: unknown) => <pre>{JSON.stringify(value, null, 2)}</pre>;

export default function Docs() {
  return <main className="manual" id="top">
    <header><a href="/" className="wordmark">MakerShop <em>/ Docs</em></a>
      <a href={repo + '/tree/' + docs.revision}>GitHub · {docs.revision.slice(0,7)} ↗</a></header>
    <div className="manual-grid">
      <nav aria-label="문서 목차">{sections.map(([id,name],i) =>
        <a key={id} href={'#'+id}><i>0{i+1}</i>{name}</a>)}</nav>
      <article>
        <div className="intro"><b>MAKERSHOP   /   ENGINEERING</b>
          <h1>프로젝트 문서<span>.</span></h1>
          <p>미니 피규어 쇼핑몰 메이커샵의 현재 구현을 정리했습니다.</p>
          <div className="facts">{docs.pages.length}개 화면　·　{operations.length}개 API　·　{tables.size}개 테이블</div>
        </div>
        <section id="architecture">
          <h2>01　다이어그램</h2>
          <h3>요청 흐름</h3>
          <div className="flow">
            <div>브라우저</div><i>→</i><div>HTTPS · Nginx</div><i>→</i>
            <div className="branches"><div>화면　→　정적 웹</div><div>/api/　→　Spring Boot　→　MyBatis　→　MariaDB</div></div>
          </div>
          <h3>상품과 옵션별 재고</h3>
          <div className="flow"><div>카테고리</div><i>→</i><div>상품 · 시리즈</div><i>→</i><div>SKU별 수량</div><i>→</i><div>입출고 원장</div></div>
          <p>관리자 미리보기는 비공개입니다. 상품 등록·수정 시 image에는 최대 1200px JPEG를 Base64 본문으로 보냅니다.
            기존 옵션의 수량은 재고 조정 API에서만 변경합니다. revision이 일치하지 않으면 409로 거절합니다.</p>
          <h3>탐색과 장바구니</h3>
          <div className="flow"><div>판매 중인 상품</div><i>→</i><div>옵션 선택</div><i>→</i><div>세션 / 회원 장바구니</div><i>→</i><div>가격 · 재고 · 배송비 확인</div></div>
          <p>로그인과 회원가입 시 동일 SKU의 수량을 합산합니다. 바로 구매는 장바구니를 바꾸지 않습니다. 금액 확인은 재고를 예약하거나 주문을 생성하지 않습니다.</p>
          <h3>주문 및 재고 예약</h3>
          <div className="flow"><div>주문서 · 배송지</div><i>→</i><div>요청 키 선점</div><i>→</i><div>가격 검증 · SKU 예약</div><i>→</i><div>결제 대기 → 15분 만료 · 예약 해제</div></div>
          <p>회원 또는 비회원 세션별 Idempotency-Key를 사용합니다. 같은 키와 내용은 기존 주문번호를 반환하고 다른 내용은 409로 거절합니다. 옵션을 ID 순으로 잠그고 가격·배송비·판매 상태·가능 수량을 검증합니다. 한 항목이라도 실패하면 주문과 예약 전체를 롤백합니다.</p>
          <p>판매 가능 수량은 실재고에서 예약 수량을 뺀 값입니다. 만료 작업은 15초 간격으로 결제 대기 주문만 전환합니다. 회원은 본인 주문만, 비회원은 주문 직후 또는 주문번호와 이메일 인증 후 10분간 해당 주문만 볼 수 있습니다. 실제 결제는 아직 지원하지 않습니다.</p>
          <h3>컨테이너 의존 관계</h3>
          <p>화살표는 왼쪽 서비스가 시작할 때 필요한 대상을 가리킵니다.</p>
          {docs.graph.map(node => <div className="edge" key={node.name}>
            <code>{node.name}　{names[node.name]}</code>
            {node.dependencies.length ? node.dependencies.map(dep =>
              <span key={dep}> →　{dep} · {names[dep] || dep}</span>) : <span>선행 서비스 없음</span>}
          </div>)}
          <h3>화면 경로</h3>
          <div className="facts">{docs.pages.map(route => <code key={route}>{route}</code>)}</div>
        </section>
        <section id="adr">
          <h2>02　아키텍처 결정 기록</h2>
          <p>결정 당시의 이유를 보존하고, 빌드마다 관련 파일에 구현 근거가 남아 있는지 확인합니다.</p>
          {(docs.decisions as Decision[]).map(d => <details key={d.id}>
            <summary>ADR-{d.id}　{d.title} <i>{d.commit ? '커밋 기록' : d.verified ? '근거 확인' : '재검토 필요'}</i></summary>
            <dl><dt>배경</dt><dd>{d.context}</dd><dt>결정</dt><dd>{d.decision}</dd><dt>영향</dt><dd>{d.tradeoff}</dd></dl>
            {d.commit && <a className="source" href={repo+'/commit/'+d.commit}>결정 커밋 ↗</a>}
            {d.sources.map(file => <a className="source" key={file} href={repo+'/blob/'+docs.revision+'/'+file}>{file} ↗</a>)}
          </details>)}
        </section>
        <section id="api">
          <h2>03　API 설계서</h2>
          <p>GET /api/auth/session에서 받은 csrf 값을 변경 요청의 X-CSRF-TOKEN 헤더에 넣습니다.
            인증 전후로 세션이 교체됩니다. /api/me는 로그인, /api/admin은 관리자 추가 인증이 필요합니다.
            400은 입력 오류, 401은 인증 필요, 403은 권한 또는 CSRF 오류, 429는 요청 제한입니다. 인증 API가 돌려주는 Retry-After 헤더와 retryAfter 필드는 다시 요청할 수 있을 때까지 남은 초입니다.</p>
          <a className="source" href="/openapi.json" download>OpenAPI {spec.openapi} · JSON 다운로드 ↓</a>
          {operations.map(({path,method,op,shared}) => <div className="endpoint" key={method+path}>
            <h3><mark>{method.toUpperCase()}</mark> <code>{path}</code>　{op.summary || op.operationId}</h3>
            <p>{op.description}</p>
            <h4>요청</h4>
            {shared || op.parameters || op.requestBody
              ? json({parameters: [...(shared ?? []), ...(op.parameters ?? [])], requestBody: op.requestBody})
              : <p>요청 파라미터와 본문이 없습니다.</p>}
            <h4>응답</h4>
            {Object.entries(op.responses).map(([status,response]) =>
              <div key={status}><code>HTTP {status}</code>{example(response)}
                <details><summary>응답 명세 보기</summary>{json(response)}</details>
              </div>)}
          </div>)}
          <h3>공통 스키마</h3>
          {Object.entries(spec.components?.schemas ?? {}).map(([name, schema]) =>
            <details key={name} open><summary>{name}</summary>{json(schema)}</details>)}
        </section>
        <section id="model">
          <h2>04　데이터 모델</h2>
          <p>Flyway 적용 후의 MariaDB 구조입니다. PK는 기본 키, FK는 외래 키를 뜻합니다.</p>
          <h3>테이블 관계도 · ERD</h3>
          <div className="erd">{[...tables].map(([name,columns]) =>
            <a href={'#table-'+name} key={name}><code>{name}</code>
              {columns.map(col => <span key={col.field}>{col.keyType==='PRI' && 'PK · '}{col.field}
                {col.parentTable && ' → '+col.parentTable+'.'+col.parentField}</span>)}</a>)}</div>
          {!(docs.schema as Column[]).some(c => c.parentTable) && <p>현재 외래 키 관계가 없습니다.</p>}
          {[...tables].map(([name,columns]) => <div key={name} id={'table-'+name}>
            <h3>{name}</h3><div className="scroll"><table><thead><tr>
              {['컬럼','타입','NULL 허용','키 / 제약'].map(label => <th key={label}>{label}</th>)}
            </tr></thead><tbody>{columns.map(c => <tr key={c.field}>
              <td>{c.field}</td><td>{c.dataType}</td><td>{c.nullable}</td>
              <td>{[c.keyType==='PRI'?'PK':c.keyType,c.extra,c.parentTable && 'FK → '+c.parentTable+'.'+c.parentField].filter(Boolean).join(' · ') || '—'}</td>
            </tr>)}</tbody></table></div>
          </div>)}
        </section>
        <section id="history">
          <h2>05　변경 이력</h2>
          <p>최근 25개 커밋 기준입니다. 숫자는 추가 · 수정 · 삭제된 파일 수입니다.</p>
          {docs.history.map(h => <a key={h.sha} className="commit" href={repo+'/commit/'+h.sha}>
            <i>{h.date}　{h.sha.slice(0,7)}</i>{h.title}<span>추가 {h.counts[0]}　수정 {h.counts[1]}　삭제 {h.counts[2]}</span>
          </a>)}
        </section>
        <footer><a href="/">← 메이커샵</a><a href="#top">맨 위로 ↑</a></footer>
      </article>
    </div>
  </main>;
}
