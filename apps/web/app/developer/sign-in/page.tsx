import { Suspense } from 'react';
import { AuthForm } from '../../../components/AuthForm';

export const metadata = { title: 'Developer sign-in · Connect369' };

export default function DeveloperSignIn() {
  return (
    <main className="narrow">
      <h1>Developer sign-in</h1>
      <p>For the software team.</p>
      <Suspense>
        <AuthForm mode="sign-in" audience={{ label: 'Developer', roles: ['developer'], home: '/developer' }} />
      </Suspense>
    </main>
  );
}
