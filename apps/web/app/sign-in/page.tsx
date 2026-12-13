import Link from 'next/link';
import { Suspense } from 'react';
import { AuthForm } from '../../components/AuthForm';

export const metadata = { title: 'Sign in · Connect369' };

export default function SignIn() {
  return (
    <main className="narrow">
      <h1>Sign in</h1>
      <Suspense>
        <AuthForm mode="sign-in" />
      </Suspense>
      <p>
        New here? <Link href="/register">Create an account</Link>
      </p>
    </main>
  );
}
