import Link from 'next/link';
import { Suspense } from 'react';
import { AuthForm } from '../../components/AuthForm';

export const metadata = { title: 'Create account · Connect369' };

export default function Register() {
  return (
    <main className="narrow">
      <h1>Create an account</h1>
      <p>An account lets you book tours and follow your bookings. Buying never requires joining any programme.</p>
      <Suspense>
        <AuthForm mode="register" />
      </Suspense>
      <p>
        Already have an account? <Link href="/sign-in">Sign in</Link>
      </p>
    </main>
  );
}
