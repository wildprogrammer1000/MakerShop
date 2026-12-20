import './style.css';

export const metadata = {
  title: 'MakerShop — 메이커샵 미니 피규어',
  description: '취향 저격 미니 피규어. 메이커샵에서 소장용부터 선물용까지 골라보세요.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
