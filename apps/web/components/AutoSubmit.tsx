'use client';
/**
 * A select that applies itself (0.13.0, DEC-23): changing it submits its form, so the tour order changes at once.
 * Without script the form's own button still applies it.
 * Must never: submit anything but its own form, or hide the choice from keyboard and screen-reader users.
 * Consumers: app/tours/page.tsx (order).
 */
import type { ComponentProps } from 'react';

export function AutoSubmitSelect(props: ComponentProps<'select'>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
