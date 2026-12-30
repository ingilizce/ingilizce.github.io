/** Tells an iPhone what the sound is for. It has one setting for the whole page, but voices, microphone and music need different ones. */

const NEEDS = {
  /** In `playback` an iPhone keeps the microphone silent. */
  microphone: 'play-and-record',
  /** Speaks even if the ring switch is off, as the browser's own voices do. */
  voice: 'playback',
  /** Obeys the ring switch, and lets the visitor's own music go on. */
  music: 'ambient',
  nature: 'ambient',
};
type User = keyof typeof NEEDS;

const users = new Set<User>();

/** The first in the list above that is in use decides. Says whether that changed anything. */
export function claimSession(user: User, isUsed: boolean): boolean {
  if (isUsed) users.add(user);
  else users.delete(user);
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (!session) return false;
  const first = (Object.keys(NEEDS) as User[]).find((one) => users.has(one));
  // With nobody left the setting stays, but sound would be thin and quiet in the one for the microphone.
  const type = first ? NEEDS[first] : session.type === NEEDS.microphone ? NEEDS.voice : session.type;
  if (session.type === type) return false;
  session.type = type;
  return true;
}
