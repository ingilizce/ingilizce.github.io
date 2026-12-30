import { useEffect, useRef } from 'react';
import { folk } from '../game/content';
import { findErrand, people, personOf } from '../game/errands';
import { isOpen, offerOf, useErrands } from '../stores/errands';
import { useGame } from '../stores/game';
import { isTalking, messageFrom, useMessages } from '../stores/messages';
import { strollFor, useStroll } from '../stores/stroll';
import { helloLine, useWorld } from '../stores/world';
import Errand, { GiveTo } from './Errand';
import Icon from './Icon';
import Message, { MessageInHand } from './Messages';
import Stroll from './Stroll';
import { Flip, T } from './text';

/** True while a neighbour talks to you in the menu, or somebody gets what you carry. */
export function useVisit() {
  // What was going on in the forest is over, and so is this when the page closes.
  useEffect(() => {
    const end = () => {
      useWorld.setState({ talk: null });
      useErrands.getState().leave();
      useMessages.getState().leave();
      useStroll.getState().leave();
    };
    end();
    return end;
  }, []);
  const hasTalk = useWorld((s) => s.talk !== null);
  const hasMessage = useMessages((s) => isTalking(s.message));
  const isStrolling = useStroll((s) => s.now !== null);
  return useErrands((s) => isOpen(s.errand)) || hasMessage || hasTalk || isStrolling;
}

export function Visit() {
  const talk = useWorld((s) => s.talk);
  const errand = useErrands((s) => s.errand);
  const message = useMessages((s) => s.message);
  const strolling = useStroll((s) => s.now);
  const said = helloLine(talk);
  const who = talk?.id;
  const heading = useRef<HTMLParagraphElement>(null);
  // The pressed button is gone by then, so keyboards and screen readers go on from the words.
  useEffect(() => heading.current?.focus({ preventScroll: true }), [who]);
  if (isOpen(errand)) return <Errand errand={errand} inMenu />;
  if (isTalking(message)) return <Message message={message} inMenu />;
  if (strolling) return <Stroll now={strolling} inMenu />;
  if (!talk || !said) return null;
  const { name, role } = personOf(talk.id);
  return (
    <div className="practice">
      <div className="bubble" data-wood="light" aria-live="polite">
        <p ref={heading} tabIndex={-1} className="who">
          <strong>{name}</strong>{' '}
          <span>
            <T {...role} />
          </span>
        </p>
        <Flip key={talk.line} text={said.line} />
      </div>
      <div className="practice-actions">
        <button type="button" className="primary" data-wood="teal" onClick={() => useWorld.getState().talkTo(talk.id)}>
          {said.isLast ? <T en="Bye!" tr="Görüşürüz!" /> : <T en="Go on" tr="Devam et" />}
        </button>
      </div>
    </div>
  );
}

/** Those who say hello, have news, ask favours and go for walks, for everybody who would rather not walk, or cannot. */
export default function Neighbours() {
  const errand = useErrands((s) => s.errand);
  const { talkTo } = useWorld.getState();
  const { deliver, drop } = useErrands.getState();
  // Their errands and messages depend on what you know, carry and have turned down.
  useGame((s) => s.progress);
  useErrands((s) => s.away);
  useErrands((s) => s.isFull);
  useMessages((s) => s.away);
  const one = errand && findErrand(errand.id);
  return (
    <section className="track">
      <h3 data-wood="dark">
        <T en="Neighbours" tr="Komşular" />
      </h3>
      {one && (
        <div className="in-hand" data-wood="pale">
          <p>
            <strong>
              <T {...one.item} />
            </strong>
            <br />
            <T en={`For ${personOf(one.to).name}`} tr={people[one.to].dative} />, <T {...people[one.to].where} />
          </p>
          <button type="button" className="plain" data-wood="teal" onClick={deliver}>
            <GiveTo errand={errand!} />
          </button>
          <button type="button" className="plain" data-wood="dark" onClick={drop}>
            <T en="Drop it" tr="Bırak" />
          </button>
        </div>
      )}
      <MessageInHand />
      <ul>
        {folk.map(({ id, name, role }) => (
          <li key={id}>
            <button type="button" className="menu-item" data-wood="light" onClick={() => talkTo(id)}>
              <Icon name={offerOf(id) ? 'tag' : messageFrom(id) ? 'letter' : 'tree'} />
              <span>
                {name}
                <small>
                  {offerOf(id) ? (
                    <T en="Has a favour to ask" tr="Senden bir ricası var" />
                  ) : messageFrom(id) ? (
                    <T en="Has something to pass on" tr="Birine iletilecek bir sözü var" />
                  ) : strollFor(id) ? (
                    <T en="Would like company on a walk" tr="Yürüyüşe eşlik edecek birini arıyor" />
                  ) : (
                    <T {...role} />
                  )}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
