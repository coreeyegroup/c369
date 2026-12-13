/**
 * Customer sign-in (optional account). Browsing the website never needs one (DEC-14).
 * Must never: suggest that buying requires joining any programme.
 */
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthForm } from '../../components/AuthForm';

export const metadata = { title: 'Customer sign-in · Connect369' };

export default function SignIn() {
  return (
    <main className="narrow">
      <h1>Customer sign-in</h1>
      <p>An account is optional: you can browse without one. Sign in to follow your bookings and trips.</p>
      <Suspense>
        <AuthForm mode="sign-in" />
      </Suspense>
      <p>
        Want an account? <Link href="/register">Create one</Link>
      </p>
      <p className="note">
        Members: <Link href="/member/sign-in">Member sign-in</Link> · Office staff: <Link href="/admin/sign-in">Staff sign-in</Link>
      </p>
    </main>
  );
}
