import Screen from '../shop';

export const metadata = { title: '찜한 상품 · MakerShop', robots: { index: false } };

export default function Page() {
  return <Screen mode="wishlist" />;
}
