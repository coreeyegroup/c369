import Link from 'next/link';
import { Suspense } from 'react';
import { AuthForm } from '../../../components/AuthForm';

export const metadata = { title: 'Member sign-in · Connect369' };

export default function MemberSignIn() {
  return (
    <main className="narrow">
      <h1>Member sign-in</h1>
      <p>Welcome back. Sign in to get your share link and see the journeys people booked after you shared them.</p>
      <Suspense>
        <AuthForm mode="sign-in" audience={{ label: 'Member', roles: ['member'], home: '/member' }} />
      </Suspense>
      <p>
        Booking a tour? Use the <Link href="/sign-in">website sign-in</Link>.
      </p>
    </main>
  );
}
