import { useEffect } from 'react';
import { findKeyword, folk, keywords } from '../game/content';
import { COLOURS, places } from '../game/leaves';
import { levelOf, STEPS, stepsInLevel, titleOf } from '../game/level';
import { KNOWN } from '../game/practice';
import type { Bilingual, Keyword } from '../game/schema';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import { useWords } from '../stores/words';
import Found from './Found';
import { Steps } from './Level';
import Pages from './Pages';
import Practice from './Practice';
import { MenuBody } from './Sections';
import { Flip, T } from './text';

const KIND: Record<Keyword['kind'], Bilingual> = {
  business: { en: 'Business', tr: 'İş dünyası' },
  phrasal: { en: 'Phrasal verb', tr: 'Deyimsel fiil' },
  link: { en: 'Linking words', tr: 'Bağlayıcı' },
  word: { en: 'Strong word', tr: 'Etkili kelime' },
  idiom: { en: 'Expression', tr: 'Deyim' },
  concept: { en: 'Concept', tr: 'Kavram' },
};

/** The type of a keyword, with a leaf in its colour. */
export function Kind({ kind }: { kind: Keyword['kind'] }) {
  return (
    <>
      <span className="leaves leaves--kind" aria-hidden="true">
        <span style={{ color: COLOURS[kind] }} data-box={3} />
      </span>
      <T {...KIND[kind]} />
    </>
  );
}

const STRENGTH: Bilingual[] = [
  { en: 'New', tr: 'Yeni' },
  { en: 'Getting there', tr: 'Oturuyor' },
  { en: 'Getting there', tr: 'Oturuyor' },
  { en: 'Known well', tr: 'İyi biliyorsun' },
  { en: 'Known well', tr: 'İyi biliyorsun' },
  { en: 'Yours for good', tr: 'Artık senin' },
];

function useCounts() {
  const saved = useGame((s) => s.progress.keywords);
  const boxes = keywords.map(({ id }) => saved[id]?.box);
  const found = boxes.filter((box) => box !== undefined);
  return { found: found.length, known: found.filter((box) => box >= KNOWN).length };
}

/** Your level on a rack in the corner of the forest: when it is full of leaves, you go up. It opens your words. */
export function Rack() {
  const level = useGame((s) => levelOf(s.progress));
  const steps = useGame((s) => stepsInLevel(s.progress));
  return (
    <button type="button" className="rack" data-wood="dark" data-stands="" aria-haspopup="dialog" onClick={() => useMenu.getState().open('words')}>
      <span className="rack-title">
        <span>
          <span className="sr-only">
            <T en="Your words." tr="Kelimelerin." />{' '}
          </span>
          <T en={`Level ${level}`} tr={`${level}. seviye`} />
        </span>{' '}
        <span className="rack-count">
          {steps}/{STEPS}
        </span>
      </span>
      <Steps />
    </button>
  );
}

/** `where` is a hint for a leaf that is still out there. */
function Entry({ word, where }: { word: Keyword; where?: Bilingual }) {
  const saved = useGame((s) => s.progress.keywords[word.id]);
  const { pickUp } = useWords.getState();
  if (!saved && !where) return null;
  if (!saved)
    return (
      <li className="entry entry--hidden" data-wood="pale">
        <p>
          <strong>
            {word.level} · <Kind kind={word.kind} />
          </strong>
          <br />
          <T {...where!} />
        </p>
        {/* For those who would rather not walk, or cannot. */}
        <button type="button" className="plain" data-wood="dark" onClick={() => pickUp(word.id)}>
          <T en="Pick it up" tr="Buradan al" />
          <span className="sr-only">: {where!.en}</span>
        </button>
      </li>
    );
  return (
    <li className="entry" data-wood="light">
      <p className="entry-head">
        <strong>{word.text}</strong>{' '}
        <span>
          {word.level} · <Kind kind={word.kind} /> · <T {...STRENGTH[saved.box]} />
        </span>
      </p>
      <p lang="tr">{word.tr}</p>
      <Flip text={word.meaning} />
      <p className="example">“{word.example}”</p>
    </li>
  );
}

/** Your level, everything you have found and how well you know it, and where the leaves in the forest are. */
export default function Words() {
  const practice = useWords((s) => s.practice);
  const find = useWords((s) => s.find);
  const saved = useGame((s) => s.progress.keywords);
  const { found, known } = useCounts();
  const leaves = useWords((s) => s.leaves);
  const level = useGame((s) => levelOf(s.progress));
  const left = useGame((s) => STEPS - stepsInLevel(s.progress));
  const title = titleOf(level);
  const { practise, stop, letGo } = useWords.getState();
  // What was open in the forest is over, and so is this when the page closes.
  useEffect(() => {
    const end = () => {
      letGo();
      stop();
    };
    end();
    return end;
  }, [letGo, stop]);
  const card = find ? <Found find={find} inMenu /> : practice ? <Practice practice={practice} inMenu /> : null;
  const leave = () => {
    letGo();
    stop();
  };
  const isFound = ({ id }: Keyword) => !!saved[id];
  return (
    <MenuBody card={card} onBack={leave}>
      <div className="menu-side">
        <div className="stats" data-wood="dark">
          <p className="level">
            <T en={`Level ${level} · ${title.en}`} tr={`${level}. seviye · ${title.tr}`} />
          </p>
          <Steps />
          <p>
            <T en={`${left} ${left === 1 ? 'step' : 'steps'} to level ${level + 1}`} tr={`${level + 1}. seviyeye ${left} adım`} />
          </p>
          <p>
            <T
              en={`${found} of ${keywords.length} words, ${known} known well`}
              tr={`${found}/${keywords.length} kelime, iyi bildiğin: ${known}`}
            />
          </p>
        </div>
        {found > 0 && (
          <button type="button" className="primary" data-wood="teal" onClick={() => practise(folk[Math.floor(Math.random() * folk.length)].id)}>
            <T en="Practise your words" tr="Kelimelerini çalış" />
          </button>
        )}
      </div>
      <Pages inMenu>
        <ul>
          {keywords.filter(isFound).map((word) => (
            <Entry key={word.id} word={word} />
          ))}
          {leaves
            .map(({ word, place }) => ({ word: findKeyword(word), place }))
            .filter(({ word }) => !isFound(word))
            .map(({ word, place }) => (
              <Entry key={word.id} word={word} where={places[place].where} />
            ))}
        </ul>
      </Pages>
    </MenuBody>
  );
}
