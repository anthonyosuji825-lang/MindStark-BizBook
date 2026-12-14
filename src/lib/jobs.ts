import { templateKey } from './businessTypes';

/** Businesses that take work in and hand it back later. */
export const takesJobs = (type: string) => ['laundry', 'tailor', 'hair_salon', 'other'].includes(templateKey(type));
