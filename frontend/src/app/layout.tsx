import './style.css';

export const metadata = {
  icons: {
    icon: [32, 192, 512].map(size => ({
      url: '/logo-' + size + '.png', sizes: size + 'x' + size, type: 'image/png',
    })),
    apple: { url: '/logo-180.png', sizes: '180x180', type: 'image/png' },
  },
  title: 'MakerShop — 메이커샵 미니 피규어',
  description: '취향 저격 미니 피규어. 메이커샵에서 소장용부터 선물용까지 골라보세요.',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>{children}</body></html>;
}
