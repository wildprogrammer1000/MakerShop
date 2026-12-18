import './style.css';

export const metadata = {
  title: 'MakerShop — 메이커샵',
  description: '직접 설계하고 만드는 생활 소품, 메이커샵의 첫 컬렉션을 준비하고 있어요.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
