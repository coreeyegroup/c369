/**
 * Standard texts of the website pages (0.10.0, DEC-20), shown as "version 0" until staff publish their own version.
 * The help pages describe how the system really works today; the legal pages are marked placeholders that the owner
 * and counsel replace before the public launch.
 * Must never: promise anything the system does not do, mention earnings or joining in a customer page, or state a
 * legal position counsel has not approved (legal texts stay marked as placeholders).
 * Consumers: PagesService (public page when nothing is published; the starting text of a first draft).
 */
import type { SitePageSlug } from '@c369/contracts';

const LEGAL_NOTE = '[Placeholder] This text is a draft for the business and its counsel to replace before the public launch. It is not yet the agreed legal text.';

export const DEFAULT_PAGE_BODIES: Record<SitePageSlug, string> = {
  about: [
    '[Placeholder] Tell customers who you are: the company, the team, where you are based and why you started.',
    '## What we do',
    'We sell domestic and international tour packages. Every booking is confirmed by our tour desk with the tour operator before you travel.',
    '## How we choose operators and guides',
    '[Placeholder] Describe how operators, hotels and guides are selected and reviewed.',
    '## Company details',
    'Our registered name, office address and registration numbers are shown at the foot of every page.',
  ].join('\n\n'),
  'how-it-works': [
    'You never need an account to look around or to book. Book as a guest, or keep an optional account to see all your bookings in one place.',
    '## 1. Choose a tour and a date',
    'Each tour shows its itinerary, what is included and what is not, its departures and the price per person. The price you see is worked out by our system, not typed by hand.',
    '## 2. Hold your seats and name the travellers',
    'When you continue, the seats and rooms you chose are held for you for a short time while you add the travellers. If time runs out, the seats are released and you can start again.',
    '## 3. Our tour desk confirms',
    'Our tour desk confirms your booking with the tour operator and emails you. You can check the status at any time on the Find your booking page with your booking reference and email.',
    '## Changes and cancellations',
    'The cancellation terms shown on the tour when you booked are kept with your booking. To change or cancel, contact the tour desk with your booking reference.',
    '## Buying is never linked to joining anything',
    'You can book any tour without joining any programme, and you will never be asked to.',
  ].join('\n\n'),
  help: [
    '## Do I need an account?',
    'No. You can book as a guest. An account is optional.',
    '## How do I find my booking?',
    'Use Find your booking with your booking reference and the email address you booked with.',
    '## What does the price include?',
    'Each tour lists what is included and what is not. Prices are per person and the total for your group is shown before you book.',
    '## How long are my seats held?',
    'For a short time while you finish your booking. The page shows when the hold ends.',
    '## How do I complain?',
    'Use the Grievance page. You get a ticket number at once and can follow your complaint with it.',
  ].join('\n\n'),
  terms: [LEGAL_NOTE, '## Use of this website', '[Placeholder] Terms of use of the website.'].join('\n\n'),
  'booking-conditions': [LEGAL_NOTE, '## Booking conditions', '[Placeholder] Who you contract with, what a booking includes, payment, documents, changes and responsibilities.'].join('\n\n'),
  'cancellation-refund': [
    LEGAL_NOTE,
    '## The terms of your tour',
    'Each tour shows its own cancellation terms before you book, and those terms are kept with your booking.',
    '## Refunds',
    '[Placeholder] How and when refunds are paid, and how long they take.',
  ].join('\n\n'),
  privacy: [
    LEGAL_NOTE,
    '## What we collect and why',
    '[Placeholder] The personal data collected at each step (enquiry, booking, account), the purpose of each, who it is shared with, how long it is kept and how to ask for access, correction or erasure.',
    '## Contact',
    'Questions about your personal data: see the Grievance page.',
  ].join('\n\n'),
  'direct-selling': [
    LEGAL_NOTE,
    '## Self-declaration',
    '[Placeholder] The company’s declaration under the Consumer Protection (Direct Selling) Rules, 2021, as approved by counsel.',
    '## Officers',
    'The Grievance Officer and the Nodal Officer are named on the Grievance page.',
    '## Customers',
    'Customers buy without joining anything. No entry fee, subscription fee or purchase is ever required to take part in any programme.',
  ].join('\n\n'),
  accessibility: [
    'We want everyone to be able to find and book a tour on this website. We build each step to work with a keyboard, and tour photos carry a description for screen readers.',
    'If something does not work for you, contact the tour desk and we will help you book.',
  ].join('\n\n'),
};
