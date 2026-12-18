import AccountPage from '../account';

export const metadata = { title: '대시보드 · MakerShop', robots: { index: false } };

export default function Page() {
  return <AccountPage mode="dashboard"/>;
}
