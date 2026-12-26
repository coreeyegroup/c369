/**
 * How place and tour names are compared (0.26.0): small letters, no accents, punctuation as spaces, so "Chichén Itzá"
 * and "Chichen-Itza" are the same words. The globe and the tour search share it, so a "See trips" link always finds
 * the trip that put it there.
 * Must never: drop letters of other scripts, or be used for anything stored or shown.
 * Consumers: lib/globe, lib/tour-filter.
 */
export const fold = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
