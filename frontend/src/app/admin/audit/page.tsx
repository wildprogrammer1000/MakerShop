import AccountPage from '../../account';

export const metadata = { title: '활동 기록 · MakerShop', robots: { index: false } };

export default function Page() {
  return <AccountPage mode="audit"/>;
}
