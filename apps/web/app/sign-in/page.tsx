import Link from 'next/link';
import { Suspense } from 'react';
import { AuthForm } from '../../components/AuthForm';

export const metadata = { title: 'Sign in · Connect369' };

export default function SignIn() {
  return (
    <main className="narrow">
      <h1>Sign in</h1>
      <p>Book tours and manage your trips.</p>
      <Suspense>
        <AuthForm mode="sign-in" />
      </Suspense>
      <p>
        New here? <Link href="/register">Create an account</Link>
      </p>
      <p className="note">
        Members: <Link href="/member/sign-in">Member sign-in</Link> · Office staff: <Link href="/admin/sign-in">Staff sign-in</Link>
      </p>
    </main>
  );
}
