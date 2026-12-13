import { Suspense } from 'react';
import { AuthForm } from '../../../components/AuthForm';

export const metadata = { title: 'Staff sign-in · Connect369' };

export default function AdminSignIn() {
  return (
    <main className="narrow">
      <h1>Staff sign-in</h1>
      <p>For office staff. Accounts are created by an administrator.</p>
      <Suspense>
        <AuthForm mode="sign-in" audience={{ label: 'Admin', roles: ['admin', 'developer', 'owner', 'auditor', 'compliance'], home: '/admin' }} />
      </Suspense>
    </main>
  );
}
