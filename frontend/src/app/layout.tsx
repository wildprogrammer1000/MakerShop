import './style.css';

export const metadata = {
  title: 'MakerShop — 메이커샵 미니 피규어',
  description: '책상 위의 작은 친구들. 메이커샵에서 3D 프린터로 직접 출력한 미니 피규어를 만나보세요.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
