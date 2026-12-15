/**
 * Standard texts of the website pages (0.10.0, DEC-20), shown as "version 0" until staff publish their own version.
 * The help pages describe how booking really works today, in travellers' words (0.16.0, DEC-26: no notes to staff); the legal pages are marked placeholders that the owner
 * and counsel replace before the public launch.
 * Must never: promise anything the system does not do, mention earnings or joining in a customer page, or state a
 * legal position counsel has not approved (legal texts stay marked as placeholders).
 * Consumers: PagesService (public page when nothing is published; the starting text of a first draft).
 */
import type { SitePageSlug } from '@c369/contracts';

const LEGAL_NOTE = '[Placeholder] This text is a draft for the business and its counsel to replace before the public launch. It is not yet the agreed legal text.';

export const DEFAULT_PAGE_BODIES: Record<SitePageSlug, string> = {
  about: [
    'Connect369 brings you journeys across India and the world, chosen for the places they open up and the people who host them.',
    '## What we do',
    'Small-group departures, private journeys and holidays made to order. We look after every booking ourselves, from your first question to the journey home.',
    '## The people on the ground',
    'Each journey is hosted by a local partner we know well. We check their licences, insurance and past trips before a journey goes on sale, and we keep listening to travellers after they return.',
    '## Company details',
    'Our registered name, office address and registration numbers are at the foot of every page.',
  ].join('\n\n'),
  'how-it-works': [
    'Look around and book without an account. If you like, keep one to see all your trips in one place.',
    '## 1. Choose your journey and date',
    'Every journey shows its day-by-day plan, what is included, its dates and the full price per person, taxes included.',
    '## 2. Tell us who is travelling',
    'Your seats and rooms are held for you while you add the travellers. If the hold ends, the seats go back on sale and you can start again.',
    '## 3. We confirm your trip',
    'We confirm every booking with your hosts and let you know by email. Check your booking at any time with your booking reference and email.',
    '## Changes and cancellations',
    'The cancellation terms shown when you booked stay with your booking. To change or cancel, contact us with your booking reference.',
    '## Booking is never linked to joining anything',
    'You can book any journey without joining any programme, and you will never be asked to.',
  ].join('\n\n'),
  help: [
    '## Do I need an account?',
    'No. You can book as a guest. An account is optional.',
    '## How do I find my booking?',
    'Use Find your booking with your booking reference and the email address you booked with.',
    '## What does the price include?',
    'Each journey lists what is included and what is not. Prices are per person, taxes included, and your total is shown before you book.',
    '## How long are my seats held?',
    'For a short while as you finish your booking. The page shows when the hold ends.',
    '## How do I raise a complaint?',
    'Use the Complaints page. You get a reference at once and can follow your complaint with it.',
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
    'We want everyone to be able to find and book a journey here. Every step works with a keyboard, and photos carry a description for screen readers.',
    'If something does not work for you, contact us and we will help you book.',
  ].join('\n\n'),
};
