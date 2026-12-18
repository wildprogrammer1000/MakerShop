'use client';

import { AccountLink } from './account';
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
    </svg>MakerShop</strong><div className="home-tools"><small>COMING SOON</small><AccountLink/></div></header>
    <section>
      <article><b>MAKERSHOP &nbsp; / &nbsp; VOL. 01</b>
        <h1>책상 위의<br/>작은 친구들<span>.</span></h1>
        <p>{message}</p>
      </article>
      <figure>
        <svg viewBox="0 0 500 500" role="img" aria-label="크림색 배와 동그란 발을 가진 주황색 고양이 미니 피규어">
          <defs>
            <radialGradient id="orange" cx=".32" cy=".22" r=".83">
              <stop stopColor="#ffb366"/><stop offset=".65" stopColor="#ff742c"/><stop offset="1" stopColor="#cf4113"/>
            </radialGradient>
            <radialGradient id="cream" cx=".35" cy=".25" r=".8">
              <stop stopColor="#fff9e8"/><stop offset=".75" stopColor="#ffe9c3"/><stop offset="1" stopColor="#e5ae78"/>
            </radialGradient>
            <pattern id="layers" width="4" height="3" patternUnits="userSpaceOnUse">
              <path d="M0 0h4" stroke="#913608" strokeOpacity=".14"/>
            </pattern>
            <filter id="blur" x="-50%" y="-150%" width="200%" height="400%"><feGaussianBlur stdDeviation="10"/></filter>
            <path id="head" d="M116 168Q111 114 128 74Q136 53 155 63L214 99Q250 92 286 99L345 63Q364 53 372 74Q389 114 384 168C432 288 342 307 250 307S68 288 116 168Z"/>
          </defs>
          <ellipse cx="267" cy="417" rx="145" ry="16" fill="#754621" opacity=".32" filter="url(#blur)"/>
          <path d="M320 383Q417 393 399 320" fill="none" stroke="#e4571a" strokeWidth="35" strokeLinecap="round"/>
          <ellipse cx="250" cy="337" rx="106" ry="86" fill="url(#orange)"/>
          <ellipse cx="250" cy="357" rx="65" ry="59" fill="url(#cream)"/>
          {[181,319].map(x => <ellipse key={x} cx={x} cy="399" rx="42" ry="28" fill="url(#cream)"/>)}
          <ellipse cx="250" cy="302" rx="90" ry="14" fill="#862800" opacity=".35" filter="url(#blur)"/>
          <use href="#head" fill="url(#orange)"/>
          <use href="#head" fill="url(#layers)"/>
          {[0,1].map(side => <g key={side} transform={side ? 'translate(500 0) scale(-1 1)' : undefined}>
            <path d="M139 142Q136 115 146 87L186 112Q157 122 139 142" fill="#cf491b"/>
            <ellipse cx="183" cy="209" rx="12" ry="16" fill="#322016"/>
            <circle cx="180" cy="203" r="3.6" fill="#fff"/>
            <ellipse cx="153" cy="235" rx="16" ry="8" fill="#f04424" opacity=".65"/>
            <ellipse cx="232" cy="244" rx="29" ry="23" fill="#fff1d4"/>
            <path d="M250 236q0 17-16 13" fill="none" stroke="#492719" strokeWidth="4" strokeLinecap="round"/>
          </g>)}
          <path d="M240 232Q236 224 250 225Q264 224 260 232L254 238Q250 242 246 238Z" fill="#39241a"/>
        </svg>
        <figcaption>01 &nbsp; / &nbsp; MINI FIGURE</figcaption>
      </figure>
    </section>
    <footer>© MakerShop <a href="/docs">프로젝트 문서 ↗</a><a href="/policies">이용약관 · 개인정보</a></footer>
  </main>;
}
