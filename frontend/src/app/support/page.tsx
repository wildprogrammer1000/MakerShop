import '../account.css';
export const metadata = { title: '고객센터 · MakerShop' };
export default function Support() {
  return (
    <main className="account staff">
      <header>
        <a className="brand" href="/">
          MakerShop<span>.</span>
        </a>
        <a href="/">홈으로 ↗</a>
      </header>
      <div className="account-wrap">
        <b>MAKERSHOP　/　SUPPORT</b>
        <h1>
          고객센터<span>.</span>
        </h1>
        <p>현재 테스트 중으로 실제 청구나 택배 발송은 없습니다. 개인정보나 결제 정보를 문의에 적지 마세요.</p>
        <nav className="order-links">
          <a href="/notices">공지사항</a>　<a href="/faq">FAQ</a>　<a href="/my/orders">회원 주문 내역</a>　<a href="/guest-order">비회원 주문 조회</a>
        </nav>
        <h2>배송 및 취소</h2>
        <p>
          배송비는 주문서에서 확인할 수 있습니다. 발송 전에는 주문 상세에서 전액 취소할 수 있습니다. 발송
          후에는 배송 조회에서 택배사와 운송장 번호를 확인하세요. 배송 상태는 판매자와 구매자의 확인으로
          갱신됩니다.
        </p>
        <h2>교환·반품 및 환불</h2>
        <p>
          수령 확인 후 주문 상세에서 상품 옵션과 수량을 선택해 한 건씩 신청하세요. 회수 등록 전에는 철회할 수
          있습니다. 교환은 같은 상품의 동일 가격 옵션으로 가능하며, 품절이면 다른 옵션 또는 반품을 선택하세요.
        </p>
        <p>
          테스트 기간에는 회수비와 재배송비가 없습니다. 검수 후 주문 당시 상품 금액을 환불하며 모든 상품을
          반품하면 최초 배송비도 돌려드립니다.
        </p>
        <h2>주문 문의</h2>
        <p>
          주문 상세에서 비공개 문의를 남겨 주세요. 답변이 등록되면 주문 이메일로 알려드립니다. 비회원은
          주문번호와 이메일 인증이 필요합니다.
        </p>
        <a href="/policies">이용약관 · 개인정보 처리방침</a>
      </div>
    </main>
  );
}
