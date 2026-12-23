'use client';

import { FormEvent, useEffect, useState } from 'react';
import './account.css';
import { CommunityAdmin, Google } from './community';
import Catalog, {catalogTitles, type CatalogMode, type Data} from './admin/catalog';

import { Queue } from './fulfillment';
import { PaymentsAdmin } from './payments';
import Orders from './orders';
import StoreSettings from './admin/store-settings';
import { AdminShell, Overview, Activity } from './admin/workspace';

type User = {email:string; nickname:string; role:'MEMBER'|'ADMIN'};
type Session = {csrf:string; user: User|null};
export type EventRow = {id:number; actor:number|null; action:string; time:string};
type Mode = 'members'|'reviews'|'promotions'|'content'|CatalogMode|'shipments'|'claims'|'inquiries'|'payments'|'reconciliation'|'orders'|'order'|'display'|'settings'|'login'|'signup'|'reset'|'admin'|'profile'|'dashboard'|'audit';

async function get<T>(path:string): Promise<T> {
  const r = await fetch('/api/'+path, {cache:'no-store'});
  if (!r.ok) throw Error(r.status===403 ? '접근 권한이 없습니다.' : '세션을 확인할 수 없어요. 새로고침해 주세요.');
  return r.json();
}

class RateLimit extends Error {
  constructor(message:string, readonly seconds:number) { super(message); }
}

async function write(path:string, data:object, method='POST') {
  const {csrf} = await get<Session>('auth/session');
  const r = await fetch('/api/'+path, {method, headers:{'X-CSRF-TOKEN':csrf,'Content-Type':'application/json'},body:JSON.stringify(data)});
  if (!r.ok) {
    const result = await r.json().catch(()=>null);
    const seconds=Number(r.headers.get('Retry-After') || result?.retryAfter);
    if (r.status===429 && seconds>0) throw new RateLimit(result?.message || '요청이 많아요.',seconds);
    throw Error(result?.message || (r.status===429 ? '요청이 많아요. 잠시 후 다시 시도해 주세요.' :
      r.status===403 || r.status===401 ? '인증이 만료됐어요. 다시 로그인해 주세요.' : '요청을 완료하지 못했어요. 다시 시도해 주세요.'));
  }
}

function destination(admin:boolean) {
  const next = new URLSearchParams(location.search).get('next') || '';
  const allowed = admin ? ['/admin','/admin/members','/admin/reviews','/admin/content','/admin/promotions','/admin/shipments','/admin/claims','/admin/inquiries','/admin/payments','/admin/reconciliation','/admin/orders','/admin/display','/admin/settings','/admin/audit','/my/profile',...Object.keys(catalogTitles).map(k=>'/admin/'+k)] : ['/','/my','/wishlist','/reviews','/benefits','/checkout','/my/orders','/my/addresses','/my/profile','/docs','/cart','/products','/search'];
  if (!admin && /^\/product\?id=\d+$/.test(next)) return next;
  return allowed.includes(next) ? next : admin ? '/admin' : '/my';
}

export function AccountLink() {
  const [user,setUser] = useState<User|null>(null);
  useEffect(()=>{
    get<Session>('auth/session').then(s=>setUser(s.user)).catch(()=>{});
  },[]);
  return <a className="account-link" href={user?.role==='ADMIN'?'/admin':user?'/my':'/login?next=/'}>
    {user?.role==='ADMIN'?'관리자':user?'내 계정':'로그인'}</a>;
}

function Password({name='password',label='비밀번호',fresh=false}:{name?:string;label?:string;fresh?:boolean}) {
  return <label>{label}<input name={name} type="password" autoComplete={fresh?'new-password':'current-password'}
    minLength={fresh?8:undefined} maxLength={72} placeholder={fresh?'8자 이상 입력해 주세요':'비밀번호 입력'} required/></label>;
}

function NewPassword() {
  return <><Password fresh label="새 비밀번호"/><Password fresh name="repeat" label="비밀번호 확인"/></>;
}

const headings = {members:'회원 관리',reviews:'리뷰 관리',promotions:'쿠폰 관리',content:'공지·FAQ',shipments:'배송 관리',claims:'교환·반품 관리',inquiries:'주문 문의',payments:'결제 내역',reconciliation:'결제 대사',orders:'주문 관리',order:'주문 상세',...catalogTitles,display:'진열 관리',settings:'배송비 설정',login:'로그인',signup:'회원가입',reset:'비밀번호 찾기',admin:'관리자 로그인',
  profile:'내 계정',dashboard:'운영 대시보드',audit:'활동 기록'};
const actions:Record<string,string> = {
  ORDER_PACKING:'상품 준비',ORDER_SHIPPED:'상품 발송',ORDER_DELIVERED:'배송 완료',INQUIRY_ANSWERED:'문의 답변',
  CLAIM_REJECTED:'신청 반려',CLAIM_COLLECTING:'회수 등록',CLAIM_INSPECTED:'검수 완료',CLAIM_RESHIPPED:'교환 발송',CLAIM_EXCHANGED:'교환 완료',CLAIM_REFUNDING:'반품 환불 요청',CLAIM_RECHECK:'반품 환불 대사',
  PAYMENT_CANCEL_REQUESTED:'결제 전액 취소 요청',
  DISPLAY_UPDATED:'홈 진열 변경', SHIPPING_UPDATED:'배송비 변경',
  PRODUCT_CREATED:'상품 등록', PRODUCT_DRAFT:'상품 임시저장', PRODUCT_ACTIVE:'상품 판매 설정', PRODUCT_STOPPED:'상품 판매 중지',
  CATEGORY_CREATED:'카테고리 등록', CATEGORY_UPDATED:'카테고리 수정', CATEGORY_DELETED:'카테고리 삭제', STOCK_ADJUSTED:'재고 조정',
  ADMIN_CREATED:'관리자 생성', ADMIN_LOGIN:'관리자 로그인', ADMIN_LOGOUT:'관리자 로그아웃',
  ADMIN_LOGIN_FAILED:'관리자 로그인 실패', ADMIN_CODE_FAILED:'추가 인증 실패', ADMIN_CODE_SENT:'추가 인증번호 발송',
  REVIEW_MODERATED:'후기 공개 설정', POST_CREATED:'글 등록', POST_UPDATED:'글 수정', POST_DELETED:'글 삭제',
  MEMBER_SUSPENDED:'회원 정지', MEMBER_ENABLED:'정지 해제', COUPON_CREATED:'쿠폰 생성', COUPON_ISSUED:'쿠폰 발급', POINTS_ADJUSTED:'적립금 조정', GOOGLE_LINKED:'Google 연결',
  MEMBER_LOGIN:'회원 로그인', MEMBER_LOGOUT:'회원 로그아웃', MEMBER_WITHDRAWN:'회원 탈퇴',
  PASSWORD_CHANGED:'비밀번호 변경', PROFILE_CHANGED:'닉네임 변경'
};

export default function AccountPage({mode}:{mode:Mode}) {
  const [email,setEmail] = useState('');
  const [sent,setSent] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [user,setUser] = useState<User|null>(null);
  const [summary,setSummary] = useState<{members:number;pendingPayments:number;unshipped:number;openClaims:number;unanswered:number;data:Data}>();
  const [events,setEvents] = useState<EventRow[]>([]);
  const [deadline,setDeadline] = useState(0);
  const [wait,setWait] = useState(0);
  const [limit,setLimit] = useState('');
  function countdown(seconds:number,message='') {
    setDeadline(Date.now()+seconds*1000);
    setWait(seconds);
    setLimit(message);
  }
  const admin = mode==='admin';
  const catalog = mode in catalogTitles;
  const community = mode==='members'||mode==='reviews'||mode==='promotions'||mode==='content';
  const staff = community||mode==='shipments'||mode==='claims'||mode==='inquiries'||mode==='payments'||mode==='reconciliation'||mode==='orders'||mode==='order'||mode==='display'||mode==='settings'||catalog||mode==='dashboard'||mode==='audit';
  const restricted = staff || mode==='profile';
  const signup = mode==='signup';
  const reset = mode==='reset';
  const codeFlow = admin || signup || reset;
  const [back,setBack] = useState('');
  useEffect(()=>{
    if (error || notice) document.querySelector('.account [role]')?.scrollIntoView({block:'nearest'});
  },[error,notice]);

  useEffect(()=>{
    const next = destination(admin);
    setBack('?next='+encodeURIComponent(next));
    const status = new URLSearchParams(location.search).get('status');
    if (status==='changed') setNotice('비밀번호가 변경됐어요. 새 비밀번호로 로그인해 주세요.');
    if (status==='closed') setNotice('회원 탈퇴가 완료됐어요.');
    if (!restricted) return;
    get<Session>('auth/session').then(async s=>{
      if (!s.user || (staff && s.user.role!=='ADMIN')) {
        location.replace((staff?'/admin/login':'/login')+'?next='+encodeURIComponent(location.pathname));
        return;
      }
      setUser(s.user);
      if (mode==='dashboard' || mode==='audit') {
        const audit = get<EventRow[]>('admin/audit').then(setEvents);
        const stats = mode==='dashboard' && Promise.all([get<{members:number;pendingPayments:number;unshipped:number;openClaims:number;unanswered:number}>('admin/dashboard'), get<Data>('admin/catalog')])
          .then(([stats,data])=>setSummary({...stats,data}));
        await Promise.all([audit,stats]);
      }
    }).catch(e=>setError(e.message));
    const restore = (e:PageTransitionEvent)=>{if (e.persisted) location.reload();};
    window.addEventListener('pageshow',restore);
    return ()=>window.removeEventListener('pageshow',restore);
  },[admin,mode,restricted,staff]);

  useEffect(()=>{
    if (!deadline) return;
    const timer=setInterval(()=>{
      const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));
      setWait(left);
      if (!left) {setDeadline(0);setLimit('');}
    },500);
    return ()=>clearInterval(timer);
  },[deadline]);

  async function run(task:()=>Promise<void>) {
    if (busy) return;
    setError(''); setNotice(''); setBusy(true);
    try {await task();} catch(e) {if(e instanceof RateLimit) countdown(e.seconds,e.message); else setError(e instanceof TypeError?'연결을 확인하고 다시 시도해 주세요.':(e as Error).message);}
    finally {setBusy(false);}
  }

  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const data=new FormData(form);
    const field=(key:string)=>String(data.get(key)??'');
    const password=field('password');
    const account={email:email.trim()};
    const proof={account,code:field('code')};
    run(async()=>{
      if (data.has('repeat') && Array.from(password).length < 8) throw Error('비밀번호는 8자 이상 입력해 주세요.');
      if (data.has('repeat') && password!==field('repeat')) throw Error('비밀번호가 서로 달라요.');
      if (form.name==='nickname' && user) {
        const nickname=field('nickname').trim();
        await write('me',{nickname},'PATCH');
        setUser({...user,nickname}); setNotice('닉네임을 저장했어요.');
      } else if (form.name==='change' && user) {
        await write('me/password',{password,current:field('current')});
        location.replace((user.role==='ADMIN'?'/admin/login':'/login')+'?status=changed');
      } else if (form.name==='close') {
        if (!confirm('계정과 회원정보를 삭제할까요? 되돌릴 수 없습니다.')) return;
        await write('me',{password},'DELETE');
        location.replace('/login?status=closed');
      } else if (codeFlow && !sent) {
        await write('auth/'+mode+'/code',admin?{account,password}:account);
        setSent(true);countdown(60);
      } else if (reset) {
        await write('auth/reset',{proof,password});
        location.replace('/login?status=changed');
      } else {
        if (signup) await write('auth/signup',{proof,password,nickname:field('nickname'),terms:data.has('terms'),privacy:data.has('privacy')});
        else if (admin) await write('auth/admin/verify',proof);
        else await write('auth/login',{account,password});
        location.replace(destination(admin));
      }
    });
  }

  const logout = ()=>run(async()=>{await write('auth/logout',{});location.replace('/');});
  const content = <>
      {limit && wait>0 && <p role="alert">{limit} {wait>=60?Math.floor(wait/60)+'분 ':''}{wait%60}초 후 다시 시도해 주세요.</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {restricted && !user && !error && <p>로그인 상태 확인 중…</p>}
      {!restricted && <>
        {mode==='login' && <Google/>}
        <form onSubmit={submit}>
          <label>이메일<input name="email" type="email" autoComplete="username" value={email} onChange={e=>{setEmail(e.target.value);countdown(0);}}
            readOnly={sent} required maxLength={254} placeholder="name@example.com"/></label>
          {!sent && (admin||mode==='login') && <Password/>}
          {sent && <>
            <p>{signup?'가입할 수 있는 주소':reset?'등록된 회원 주소':'관리자 주소'}로 보낸 인증번호를 10분 안에 입력해 주세요.</p>
            <label>인증번호<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} placeholder="숫자 8자리" required/></label>
            <button type="button" className="plain" onClick={()=>{setSent(false);setError('');}}>이메일 변경 / 다시 요청{wait>0?' ('+wait+'초)':''}</button>
            {signup && <label>닉네임<input name="nickname" maxLength={40} required autoComplete="nickname"/></label>}
            {!admin && <NewPassword/>}
            {signup && <>{[['terms','이용약관'],['privacy','개인정보 수집·이용']].map(([key,label])=>
              <div className="consent" key={key}><label><input name={key} type="checkbox" required/>[필수] {label} 동의</label>
                <a href={'/policies#'+key} target="_blank" rel="noopener">보기 ↗</a></div>)}</>}
          </>}
          <button disabled={busy||(!sent && wait>0)}>{busy?'처리 중…':!sent&&wait>0?wait+'초 후 다시 요청':codeFlow&&!sent?'인증번호 받기':signup?'가입하고 시작하기':reset?'비밀번호 재설정':admin?'인증하고 로그인':'로그인'}</button>
        </form>
        <nav>{mode==='login'?<><a href={'/signup'+back}>회원가입</a><a href="/guest-order">비회원 주문 조회</a><a href="/reset">비밀번호 찾기</a></>:
          <a href={'/login'+(admin?'':back)}>회원 로그인</a>}</nav>
      </>}
      {user && mode==='profile' && <>
        {user.role==='MEMBER' && <Google profile/>}
        {user.role==='MEMBER' && <nav><a href="/my">마이페이지</a><a href="/my/orders">주문 내역</a><a href="/my/addresses">배송지 관리</a></nav>}
        <form name="nickname" onSubmit={submit}><label>닉네임<input name="nickname" defaultValue={user.nickname} maxLength={40} required/></label>
          <button disabled={busy}>닉네임 저장</button></form>
        <details><summary>비밀번호 변경</summary><form name="change" onSubmit={submit}><Password name="current" label="현재 비밀번호"/><NewPassword/>
          <button disabled={busy}>변경 후 다시 로그인</button></form></details>
        {user.role==='MEMBER' && <details><summary>회원 탈퇴</summary><form name="close" onSubmit={submit}>
          <p>탈퇴하면 이메일과 닉네임 등 계정 정보가 삭제됩니다.</p><Password/><button disabled={busy}>회원 탈퇴</button>
        </form></details>}
      </>}
  </>;

  if (staff || (mode==='profile' && user?.role==='ADMIN')) {
    if (!user) return <main className="account"><div className="account-wrap">{content}</div></main>;
    return <AdminShell mode={mode} title={headings[mode]} user={user} logout={logout} busy={busy}>
      {content}
      {(mode==='display'||mode==='settings') && <StoreSettings mode={mode}/>}
      {(mode==='shipments'||mode==='claims'||mode==='inquiries') && <Queue mode={mode}/>}
      {(mode==='payments'||mode==='reconciliation') && <PaymentsAdmin review={mode==='reconciliation'}/>}
      {(mode==='orders'||mode==='order') && <Orders mode={mode} user={user} admin/>}
      {community && <CommunityAdmin mode={mode}/>}
      {catalog && <Catalog mode={mode as CatalogMode}/>}
      {mode==='dashboard' && (summary ? <Overview {...summary} events={events} actions={actions}/> :
        !error && <p>운영 현황을 불러오는 중…</p>)}
      {mode==='audit' && <Activity events={events} actions={actions}/>}
    </AdminShell>;
  }

  return <main className="account">
    <header><a className="brand" href="/">MakerShop<span>.</span></a>
      {user ? <button className="plain" onClick={logout} disabled={busy}>로그아웃</button>
        : <a href="/">쇼핑몰로 돌아가기 ↗</a>}</header>
    <div className="account-wrap">
      <b>{admin?'MAKERSHOP　/　ADMIN':'MAKERSHOP　/　ACCOUNT'}</b>
      <h1>{headings[mode]}<span>.</span></h1>
      {user && <p>{user.nickname} · {user.email}</p>}
      {content}
    </div>
    <footer>© MakerShop<a href="/policies">이용약관 · 개인정보 처리방침</a></footer>
  </main>;
}
