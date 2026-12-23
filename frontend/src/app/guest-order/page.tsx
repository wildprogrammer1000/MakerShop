import Screen from '../shop';

export const metadata = { title: '비회원 주문 조회 · MakerShop', robots: { index: false } };

export default function Page() {
  return <Screen mode="guest-order"/>;
}
