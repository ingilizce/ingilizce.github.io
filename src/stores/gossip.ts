/** What a neighbour is telling you. The only place that knows whether it is a hello, thanks or news. */
import { create } from 'zustand';
import { metEvent, talkWith } from '../game/gossip';
import type { Bilingual } from '../game/schema';
import { offerOf } from './errands';
import { useGame } from './game';
import { strollFor } from './stroll';

type Chat = {
  /** Folk id. */
  who: string;
  lines: Bilingual[];
  /** Afterwards they ask you for something, or to walk with them. */
  asks: boolean;
};

/** Fixed when a conversation starts, because hearing the news makes it old. */
export const useGossip = create<{ chat: Chat | null }>(() => ({ chat: null }));

/** What they would say if you talked to them now. With something to ask, they skip the usual hello after the first time. */
function chatWith(who: string) {
  const { progress } = useGame.getState();
  const { kind, lines, event } = talkWith(who, progress);
  const hasMet = !!progress.diary[metEvent(who)];
  // Nobody says thank you and asks for the next thing in one breath.
  const asks = kind !== 'thanks' && (offerOf(who) !== null || (kind === 'hello' && strollFor(who) !== null));
  return { chat: { who, lines: kind === 'hello' && hasMet && asks ? [] : lines, asks }, event };
}

/** Starts a conversation and writes into the diary what is no longer news. */
export function startChat(who: string): Chat {
  const { chat, event } = chatWith(who);
  const { remember } = useGame.getState();
  remember(metEvent(who), 'talk');
  if (event) remember(event, 'told');
  useGossip.setState({ chat });
  return chat;
}

/** Everything they may say when you come near, to prepare the voice. */
export function linesAhead(who: string): Bilingual[] {
  const { lines, asks } = chatWith(who).chat;
  return asks ? [...lines, (offerOf(who) ?? strollFor(who))!.ask.say] : lines;
}
