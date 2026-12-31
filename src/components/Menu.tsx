import { useEffect, useRef, type ReactNode } from 'react';
import type { Bilingual } from '../game/schema';
import { useGame } from '../stores/game';
import { isMenuOpen, useMenu, type MenuPage } from '../stores/menu';
import { useName } from '../stores/name';
import { tableSituation, useWorld } from '../stores/world';
import Help, { HomeScreenHelp } from './Help';
import Icon from './Icon';
import { NameForm } from './NameTag';
import Places from './Places';
import { T } from './text';
import type { useBackground } from './useBackground';
import Words from './Words';
import { hush } from './useSpeech';
// After those of the cards, because here they look different.
import '../styles/menu.css';

const TITLE: Record<MenuPage, Bilingual> = {
  home: { en: 'Menu', tr: 'Menü' },
  places: { en: 'Places in the forest', tr: 'Ormandaki yerler' },
  words: { en: 'Your words', tr: 'Kelimelerin' },
  name: { en: 'Your name', tr: 'Adın' },
  help: { en: 'How to play', tr: 'Nasıl oynanır?' },
  fullscreen: { en: 'Full screen', tr: 'Tam ekran' },
};

type Settings = {
  sound: { available: boolean; muted: boolean; setMuted: (muted: boolean) => void };
  background: ReturnType<typeof useBackground>;
  fullscreen: { available: boolean; isOn: boolean; needsHomeScreen: boolean; setOn: (isOn: boolean) => void };
  turkish: boolean;
  setTurkish: (turkish: boolean) => void;
};
type ItemProps = { icon: Parameters<typeof Icon>[0]['name']; onClick: () => void; children: ReactNode };

function Item({ icon, onClick, children }: ItemProps) {
  return (
    <li>
      <button type="button" className="menu-item" data-wood="light" onClick={onClick}>
        <Icon name={icon} />
        <span>{children}</span>
      </button>
    </li>
  );
}

function Switch({ icon, isOn, onClick, children }: ItemProps & { isOn: boolean }) {
  return (
    <li>
      <button type="button" role="switch" aria-checked={isOn} className="menu-item" data-wood="light" onClick={onClick}>
        <Icon name={icon} />
        <span>{children}</span>
        <span className="switch" aria-hidden="true" />
      </button>
    </li>
  );
}

const NeedsSound = () => (
  <small>
    <T en="You hear it when Sound is on." tr="Ses açıkken duyarsın." />
  </small>
);

function Home({ sound, background, fullscreen, turkish, setTurkish }: Settings) {
  const { music, nature } = background;
  const screen = useGame((s) => s.screen);
  const isDream = useGame((s) => s.mode === 'dream');
  const isWalking = useWorld((s) => s.mode === 'walking' && !s.hasFailed);
  const name = useName((s) => s.name);
  const { openMap, openBriefing } = useGame.getState();
  const { open, close } = useMenu.getState();
  return (
    <div className="menu-home">
      <ul>
        <li>
          <button type="button" className="primary menu-continue" data-wood="teal" onClick={close}>
            <T en="Continue" tr="Devam et" />
          </button>
        </li>
        {screen === 'meeting' && (
          <Item icon="back" onClick={openMap}>
            {isDream ? <T en="Wake up" tr="Uyan" /> : <T en="Leave the conversation" tr="Konuşmadan çık" />}
            <small>
              <T en="What you have learned is saved." tr="Öğrendiklerin kayıtlı kalır." />
            </small>
          </Item>
        )}
        {(screen === 'briefing' || screen === 'result') && (
          <Item icon="back" onClick={openMap}>
            <T en="Back to the forest" tr="Ormana dön" />
          </Item>
        )}
        {screen === 'map' && isWalking && (
          <Item icon="go" onClick={() => openBriefing(tableSituation.id)}>
            <T en="Go straight to the meeting" tr="Doğrudan toplantıya geç" />
          </Item>
        )}
        {/* A meeting must be left first: a place would start another one. */}
        {screen !== 'meeting' && (
          <Item icon="map" onClick={() => open('places')}>
            <T en="Places and your progress" tr="Yerler ve ilerlemen" />
          </Item>
        )}
        {screen !== 'meeting' && (
          <Item icon="leaf" onClick={() => open('words')}>
            <T {...TITLE.words} />
          </Item>
        )}
        <Item icon="tag" onClick={() => open('name')}>
          <T {...TITLE.name} />
          {name && <small>{name}</small>}
        </Item>
        <Item icon="help" onClick={() => open('help')}>
          <T {...TITLE.help} />
        </Item>
      </ul>
      <ul className="menu-switches">
        {sound.available && (
          <Switch icon={sound.muted ? 'muted' : 'sound'} isOn={!sound.muted} onClick={() => sound.setMuted(!sound.muted)}>
            <T en="Sound" tr="Ses" />
          </Switch>
        )}
        {background.available && (
          <>
            <Switch icon="music" isOn={music.isOn} onClick={() => music.setOn(!music.isOn)}>
              <T en="Music" tr="Müzik" />
              {music.isOn && sound.muted && <NeedsSound />}
            </Switch>
            <Switch icon="tree" isOn={nature.isOn} onClick={() => nature.setOn(!nature.isOn)}>
              <T en="Forest sounds" tr="Orman sesleri" />
              {nature.isOn && sound.muted && <NeedsSound />}
            </Switch>
          </>
        )}
        {fullscreen.available && (
          <Switch icon="whole" isOn={fullscreen.isOn} onClick={() => fullscreen.setOn(!fullscreen.isOn)}>
            <T {...TITLE.fullscreen} />
          </Switch>
        )}
        {fullscreen.needsHomeScreen && (
          <Item icon="whole" onClick={() => open('fullscreen')}>
            <T {...TITLE.fullscreen} />
          </Item>
        )}
        <Switch icon="language" isOn={turkish} onClick={() => setTurkish(!turkish)}>
          <span lang="tr">Türkçe</span>
        </Switch>
      </ul>
    </div>
  );
}

/** One menu for the whole game, on every screen. Escape opens and closes it. */
export default function Menu(settings: Settings) {
  const page = useMenu((s) => s.page);
  const back = useMenu((s) => s.back);
  const { open, close } = useMenu.getState();
  const screen = useGame((s) => s.screen);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const isOpen = page !== null;

  useEffect(() => {
    if (!isOpen) return dialog.current?.close();
    hush();
    // In Safari on an iPhone it lies on the page, where that is right now.
    document.documentElement.style.setProperty('--scrolled', `${scrollY}px`);
    dialog.current?.showModal();
    useMenu.setState({ element: dialog.current });
    return () => useMenu.setState({ element: null });
  }, [isOpen]);
  // A new page starts at its title for keyboards and screen readers.
  useEffect(() => {
    if (page) heading.current?.focus();
  }, [page]);
  // Whatever moved the game on, also the Back button, is done with the menu.
  useEffect(() => close(), [screen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // With the menu open, the dialog itself listens to Escape. A tile in the hand is put down first.
      if (e.key !== 'Escape' || e.repeat || isMenuOpen() || document.querySelector('.tile--flying')) return;
      e.preventDefault();
      open();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className={`menu ${page ? `menu--${page}` : ''}`}
      aria-labelledby="menu-title"
      // The event comes late: by then the menu may be open again.
      onClose={(e) => e.currentTarget.open || close()}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      {page && (
        <div className="menu-page">
          <div className="menu-head" data-wood="dark">
            {page !== 'home' && (
              <button type="button" className="tool" data-wood="slice" data-back="" onClick={back ?? (() => open())}>
                <Icon name="back" />
                <span className="sr-only">{back ? <T en="Back" tr="Geri" /> : <T {...TITLE.home} />}</span>
              </button>
            )}
            <h2 id="menu-title" ref={heading} tabIndex={-1}>
              <T {...TITLE[page]} />
            </h2>
            <button type="button" className="tool" data-wood="slice" data-back={page === 'home' ? '' : undefined} onClick={close}>
              <Icon name="wrong" />
              <span className="sr-only">
                <T en="Close" tr="Kapat" />
              </span>
            </button>
          </div>
          {page === 'home' && <Home {...settings} />}
          {page === 'places' && <Places />}
          {page === 'words' && <Words />}
          {page === 'name' && (
            <div className="menu-name">
              <p data-wood="light">
                <T
                  en="Your colleagues call you by this name. It stays on this device. Leave it empty to go without one."
                  tr="İş arkadaşların sana bu adla seslenir. Bu cihazdan çıkmaz. İsimsiz devam etmek için boş bırak."
                />
              </p>
              <NameForm inMenu onDone={() => open()} />
            </div>
          )}
          {page === 'help' && <Help />}
          {page === 'fullscreen' && <HomeScreenHelp />}
        </div>
      )}
    </dialog>
  );
}
