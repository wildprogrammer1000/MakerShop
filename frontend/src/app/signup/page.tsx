import AccountPage from '../account';

export const metadata = { title: '회원가입 · MakerShop', robots: { index: false } };

export default function Page() {
  return <AccountPage mode="signup"/>;
}
