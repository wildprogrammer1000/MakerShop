import AccountPage from '../../account';

export const metadata = { title: '내 계정 · MakerShop', robots: { index: false } };

export default function Page() {
  return <AccountPage mode="profile"/>;
}
