'use client';

import { FormEvent, useEffect, useState } from 'react';
import './account.css';

type User = {email:string; nickname:string; role:'MEMBER'|'ADMIN'};
type Session = {csrf:string; user: User|null};
type EventRow = {id:number; actor:number|null; action:string; time:string};
type Mode = 'login'|'signup'|'reset'|'admin'|'profile'|'dashboard'|'audit';

async function get<T>(path:string): Promise<T> {
  const r = await fetch('/api/'+path, {cache:'no-store'});
  if (!r.ok) throw Error(r.status===403 ? '접근 권한이 없습니다.' : '세션을 확인할 수 없어요. 새로고침해 주세요.');
  return r.json();
}

async function write(path:string, data:object, method='POST') {
  const {csrf} = await get<Session>('auth/session');
  const r = await fetch('/api/'+path, {method, headers:{'X-CSRF-TOKEN':csrf,'Content-Type':'application/json'},body:JSON.stringify(data)});
  if (!r.ok) {
    const result = await r.json().catch(()=>null);
    throw Error(result?.message || (r.status===429 ? '요청이 많아요. 잠시 후 다시 시도해 주세요.' :
      r.status===403 || r.status===401 ? '인증이 만료됐어요. 다시 로그인해 주세요.' : '요청을 완료하지 못했어요. 다시 시도해 주세요.'));
  }
}

function destination(admin:boolean) {
  const next = new URLSearchParams(location.search).get('next') || '';
  const allowed = admin ? ['/admin','/admin/audit','/my/profile'] : ['/','/my/profile','/docs'];
  return allowed.includes(next) ? next : admin ? '/admin' : '/my/profile';
}

export function AccountLink() {
  const [user,setUser] = useState<User|null>(null);
  useEffect(()=>{
    get<Session>('auth/session').then(s=>setUser(s.user)).catch(()=>{});
  },[]);
  return <a className="account-link" href={user?.role==='ADMIN'?'/admin':user?'/my/profile':'/login?next=/'}>
    {user?.role==='ADMIN'?'관리자':user?'내 계정':'로그인'}</a>;
}

function Password({name='password',label='비밀번호',fresh=false}:{name?:string;label?:string;fresh?:boolean}) {
  return <label>{label}<input name={name} type="password" autoComplete={fresh?'new-password':'current-password'}
    minLength={fresh?8:undefined} maxLength={72} placeholder={fresh?'8자 이상 입력해 주세요':'비밀번호 입력'} required/></label>;
}

function NewPassword() {
  return <><Password fresh label="새 비밀번호"/><Password fresh name="repeat" label="비밀번호 확인"/></>;
}

const headings = {login:'로그인',signup:'회원가입',reset:'비밀번호 찾기',admin:'관리자 로그인',
  profile:'내 계정',dashboard:'운영 대시보드',audit:'활동 기록'};
const actions:Record<string,string> = {
  ADMIN_CREATED:'관리자 생성', ADMIN_LOGIN:'관리자 로그인', ADMIN_LOGOUT:'관리자 로그아웃',
  ADMIN_LOGIN_FAILED:'관리자 로그인 실패', ADMIN_CODE_FAILED:'추가 인증 실패', ADMIN_CODE_SENT:'추가 인증번호 발송',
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
  const [count,setCount] = useState<number|null>(null);
  const [events,setEvents] = useState<EventRow[]>([]);
  const [wait,setWait] = useState(0);
  const admin = mode==='admin';
  const staff = mode==='dashboard'||mode==='audit';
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
      if (mode==='dashboard') setCount((await get<{members:number}>('admin/dashboard')).members);
      if (mode==='audit') setEvents(await get<EventRow[]>('admin/audit'));
    }).catch(e=>setError(e.message));
    const restore = (e:PageTransitionEvent)=>{if (e.persisted) location.reload();};
    window.addEventListener('pageshow',restore);
    return ()=>window.removeEventListener('pageshow',restore);
  },[admin,mode,restricted,staff]);

  useEffect(()=>{
    if (wait<=0) return;
    const timer=setTimeout(()=>setWait(wait-1),1000);
    return ()=>clearTimeout(timer);
  },[wait]);

  async function run(task:()=>Promise<void>) {
    if (busy) return;
    setError(''); setNotice(''); setBusy(true);
    try {await task();} catch(e) {setError(e instanceof TypeError?'연결을 확인하고 다시 시도해 주세요.':(e as Error).message);}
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
        setSent(true);setWait(60);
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

  return <main className={'account '+(staff?'staff':'')}>
    <header><a className="brand" href="/">MakerShop<span>.</span></a>
      {user ? <button className="plain" onClick={()=>run(async()=>{await write('auth/logout',{});location.replace('/');})} disabled={busy}>로그아웃</button>
        : <a href="/">쇼핑몰로 돌아가기 ↗</a>}</header>
    <div className="account-wrap">
      <b>{admin||staff?'MAKERSHOP　/　ADMIN':'MAKERSHOP　/　ACCOUNT'}</b>
      <h1>{headings[mode]}<span>.</span></h1>
      {user && <p>{user.nickname} · {user.email}</p>}
      {user?.role==='ADMIN' && <nav><a href="/admin">대시보드</a><a href="/admin/audit">활동 기록</a><a href="/my/profile">내 계정</a></nav>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {restricted && !user && !error && <p>로그인 상태 확인 중…</p>}
      {!restricted && <>
        <form onSubmit={submit}>
          <label>이메일<input name="email" type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}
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
        <nav>{mode==='login'?<><a href={'/signup'+back}>회원가입</a><a href="/reset">비밀번호 찾기</a></>:
          <a href={'/login'+(admin?'':back)}>회원 로그인</a>}</nav>
      </>}
      {user && mode==='profile' && <>
        <form name="nickname" onSubmit={submit}><label>닉네임<input name="nickname" defaultValue={user.nickname} maxLength={40} required/></label>
          <button disabled={busy}>닉네임 저장</button></form>
        <details><summary>비밀번호 변경</summary><form name="change" onSubmit={submit}><Password name="current" label="현재 비밀번호"/><NewPassword/>
          <button disabled={busy}>변경 후 다시 로그인</button></form></details>
        {user.role==='MEMBER' && <details><summary>회원 탈퇴</summary><form name="close" onSubmit={submit}>
          <p>탈퇴하면 이메일과 닉네임 등 계정 정보가 삭제됩니다.</p><Password/><button disabled={busy}>회원 탈퇴</button>
        </form></details>}
      </>}
      {user && mode==='dashboard' && <div className="metrics">
        <div><span>가입 회원</span><strong>{count??'—'}명</strong></div>
        <div><span>매장 상태</span><strong>오픈 준비 중</strong></div>
        <a href="/admin/audit">보안 · 운영<strong>활동 기록 보기 ↗</strong></a>
      </div>}
      {user && mode==='audit' && <><p>최근 100건 · 한국 시간</p>
        {events.map(row=><div className="log-row" key={row.id}>
          <span>{actions[row.action]||row.action}</span><span>{row.actor?'계정 #'+row.actor:'—'}</span>
          <time>{new Date(row.time).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</time></div>)}</>}
    </div>
    <footer>© MakerShop<a href="/policies">이용약관 · 개인정보 처리방침</a></footer>
  </main>;
}
