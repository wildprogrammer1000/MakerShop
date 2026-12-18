'use client';

import { useEffect, useState } from 'react';

export default function Home() {
  const [message, setMessage] = useState('첫 컬렉션을 준비하고 있어요.');
  useEffect(() => {
    fetch('/api/store').then(r => r.json()).then(store => {
      if (store.announcement) setMessage(store.announcement);
    }).catch(() => { /* Keep the static announcement available offline. */ });
  }, []);

  return <main>
    <header><strong><svg viewBox="0 0 40 36" aria-hidden="true">
      <path d="M2 34V3l18 14L38 3v31H28V22l-8 6-8-6v12Z" fill="#ed501d"/>
    </svg>MakerShop</strong><small>COMING SOON</small></header>
    <section>
      <article><b>MAKERSHOP &nbsp; / &nbsp; VOL. 01</b>
        <h1>일상을 위한<br/>작은 물건들<span>.</span></h1>
        <p>직접 설계하고 한 겹씩 만드는 생활 소품.<br/>{message}</p>
      </article>
      <figure>
        <svg viewBox="0 0 500 500" role="img" aria-label="주황색 골지 갓과 크림색 받침으로 만든 테이블 조명 일러스트">
          <defs>
            <linearGradient id="base"><stop stopColor="#b39976"/><stop offset=".28" stopColor="#fff9db"/><stop offset=".69" stopColor="#e2d2af"/><stop offset="1" stopColor="#897351"/></linearGradient>
            <linearGradient id="shade"><stop stopColor="#ec4713"/><stop offset=".28" stopColor="#ff9652"/><stop offset=".62" stopColor="#fc5a14"/><stop offset="1" stopColor="#af280b"/></linearGradient>
            <filter id="blur" x="-50%" y="-100%" width="200%" height="300%"><feGaussianBlur stdDeviation="11"/></filter>
          </defs>
          <ellipse cx="294" cy="425" rx="138" ry="15" fill="#65462d" opacity=".32" filter="url(#blur)"/>
          <path d="M240 410Q354 394 391 427T510 450" stroke="#483f33" strokeWidth="5" fill="none"/>
          <path d="M192 240H308L328 407C329 441 171 441 172 407Z" fill="url(#base)"/>
          <ellipse cx="250" cy="261" rx="175" ry="29" fill="#a7300c"/>
          <ellipse cx="250" cy="268" rx="148" ry="19" fill="#ffcd74"/>
          <path d="M75 261C75 22 425 22 425 261Q250 305 75 261" fill="url(#shade)"/>
          {Array.from({length:61},(_,i) => {
            const t = Math.sin((i-30)*Math.PI/62);
            return <path key={i} d={`M250 82 C${250+100*t} 82 ${250+175*t} 151 ${250+175*t} ${283-22*t*t}`} stroke="#842409" opacity=".26" strokeWidth="2" fill="none"/>;
          })}
        </svg>
        <figcaption>01 &nbsp; / &nbsp; TABLE LAMP</figcaption>
      </figure>
    </section>
    <footer>© MakerShop <span>DESIGNED &amp; MADE IN KOREA</span></footer>
  </main>;
}
