import AccountPage from '../../account';

export const metadata = { title: '재고 관리 · MakerShop', robots: { index: false } };

export default function Page() {
  return <AccountPage mode="inventory"/>;
}
