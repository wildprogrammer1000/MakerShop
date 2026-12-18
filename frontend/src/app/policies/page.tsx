import '../account.css';

export const metadata = {title:'이용약관 및 개인정보 처리방침 · MakerShop'};

export default function Policies() {
  return <main className="account staff">
    <header><a className="brand" href="/">MakerShop<span>.</span></a><a href="/">홈으로 ↗</a></header>
    <div className="account-wrap">
      <b>MAKERSHOP　/　POLICY</b>
      <h1>회원 이용 안내<span>.</span></h1>
      <p>시행일 2026년 12월 18일 · 오픈 준비 기간</p>
      <h2 id="terms">이용약관</h2>
      <p>메이커샵은 미니 피규어 쇼핑몰을 준비하고 있습니다. 현재는 무료 회원가입과 계정 관리만 제공하며 주문·결제는 받지 않습니다.</p>
      <p>본인이 관리하는 이메일로 가입해 주세요. 비밀번호와 인증번호를 타인에게 공유하거나 타인의 계정을 사용해서는 안 됩니다. 부정 사용이 확인되면 계정 이용이 제한될 수 있습니다.</p>
      <p>내 계정에서 닉네임과 비밀번호를 바꾸거나 언제든 탈퇴할 수 있습니다. 점검 시 서비스가 일시 중단될 수 있으며 중요한 변경 사항은 홈페이지에 안내합니다.</p>
      <h2 id="privacy">개인정보 수집·이용 및 처리방침</h2>
      <p>메이커샵은 이메일 인증, 로그인, 계정 관리와 부정 이용 방지를 위해 이메일 주소, 닉네임, 비밀번호 해시, 가입·동의 시각 및 인증·계정 활동 기록을 처리합니다.</p>
      <p>인증번호는 발급 후 10분간 유효합니다. 회원 정보는 탈퇴할 때까지 보관하며 탈퇴 시 계정을 삭제하고 활동 기록에서 회원 연결을 제거합니다. 인증 메일 발송과 서버 운영에는 Amazon Web Services(SES·Lightsail)를 이용합니다.</p>
      <p>로그인 유지와 요청 위조 방지에 필수 세션 쿠키를 사용합니다. 쿠키를 차단하면 로그인이 제한됩니다. 필수 정보 수집을 거부할 수 있으며 이 경우 가입은 어렵지만 공개 화면은 이용할 수 있습니다.</p>
      <p>회원 정보 열람·정정 및 탈퇴는 <a href="/my/profile">내 계정</a>에서 할 수 있습니다.</p>
    </div>
  </main>;
}
