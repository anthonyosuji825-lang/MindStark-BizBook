import { clearPin } from '../db/pin';
import { supabase } from './supabase';

/**
 * Signing out also removes the PIN on this phone. The account password is the way back in,
 * so a forgotten PIN can never lock an owner out of their own books.
 */
export async function signOutAndClearPin(): Promise<void> {
  await clearPin();
  await supabase.auth.signOut();
}