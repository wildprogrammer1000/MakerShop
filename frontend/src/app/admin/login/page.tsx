import AccountPage from '../../account';

export const metadata = { title: '관리자 로그인 · MakerShop', robots: { index: false } };

export default function Page() {
  return <AccountPage mode="admin"/>;
}
