import { useEffect } from 'react';
import { folk, keywords } from '../game/content';
import { KNOWN } from '../game/practice';
import type { Bilingual, Keyword } from '../game/schema';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import { useWords } from '../stores/words';
import Practice from './Practice';
import { Flip, T } from './text';

export const KIND: Record<Keyword['kind'], Bilingual> = {
  business: { en: 'Business', tr: 'İş dünyası' },
  phrasal: { en: 'Phrasal verb', tr: 'Deyimsel fiil' },
  link: { en: 'Linking words', tr: 'Bağlayıcı' },
  word: { en: 'Strong word', tr: 'Etkili kelime' },
};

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

/** One leaf for each keyword: a hollow until it is found, then larger the better it is known. */
function Leaves() {
  const saved = useGame((s) => s.progress.keywords);
  return (
    <span className="leaves" aria-hidden="true">
      {keywords.map(({ id, kind }) => (
        <span key={id} data-kind={kind} data-box={saved[id]?.box} />
      ))}
    </span>
  );
}

/** Your keywords on a rack in the corner of the forest. */
export function Rack() {
  const { found } = useCounts();
  return (
    <button type="button" className="rack" data-wood="dark" data-stands="" aria-haspopup="dialog" onClick={() => useMenu.getState().open('words')}>
      <span className="rack-title">
        <T en="Your words" tr="Kelimelerin" />{' '}
        <span className="rack-count">
          {found}/{keywords.length}
        </span>
      </span>
      <Leaves />
    </button>
  );
}

/** The keyword you have just found. */
export function FoundCard({ word }: { word: Keyword }) {
  return (
    <div className="bubble found">
      <p className="who">
        <T en="Written on the leaf" tr="Yaprakta yazan" />
        <span>
          {' '}
          · {word.level} · <T {...KIND[word.kind]} />
        </span>
      </p>
      <p className="found-word">{word.text}</p>
      <p lang="tr">{word.tr}</p>
      <Flip text={word.meaning} />
      <p className="example">“{word.example}”</p>
    </div>
  );
}

function Entry({ word }: { word: Keyword }) {
  const saved = useGame((s) => s.progress.keywords[word.id]);
  const collect = useGame((s) => s.collectKeyword);
  if (!saved)
    return (
      <li className="entry entry--hidden" data-wood="pale">
        <p>
          <strong>
            {word.level} · <T {...KIND[word.kind]} />
          </strong>
          <br />
          <T {...word.where} />
        </p>
        {/* For those who would rather not walk, or cannot. */}
        <button type="button" className="plain" data-wood="dark" onClick={() => collect(word.id)}>
          <T en="Pick it up" tr="Buradan al" />
          <span className="sr-only">: {word.where.en}</span>
        </button>
      </li>
    );
  return (
    <li className="entry" data-wood="light">
      <p className="entry-head">
        <strong>{word.text}</strong>{' '}
        <span>
          {word.level} · <T {...KIND[word.kind]} /> · <T {...STRENGTH[saved.box]} />
        </span>
      </p>
      <p lang="tr">{word.tr}</p>
      <Flip text={word.meaning} />
      <p className="example">“{word.example}”</p>
    </li>
  );
}

/** Everything you have found, how well you know it, and where the rest is. */
export default function Words() {
  const practice = useWords((s) => s.practice);
  const saved = useGame((s) => s.progress.keywords);
  const { found, known } = useCounts();
  const { practise, stop, closeCard } = useWords.getState();
  // What was open in the forest is over, and so is this when the page closes.
  useEffect(() => {
    closeCard();
    stop();
    return stop;
  }, [closeCard, stop]);
  if (practice) return <Practice practice={practice} inMenu />;
  const isFound = ({ id }: Keyword) => !!saved[id];
  return (
    <div className="words">
      <div className="stats" data-wood="dark">
        <p>
          <T
            en={`${found} of ${keywords.length} found, ${known} known well`}
            tr={`${keywords.length} kelimeden ${found} tanesini buldun, ${known} tanesini iyi biliyorsun`}
          />
        </p>
        <Leaves />
      </div>
      {found > 0 && (
        <button type="button" className="primary" data-wood="teal" onClick={() => practise(folk[Math.floor(Math.random() * folk.length)].id)}>
          <T en="Practise your words" tr="Kelimelerini çalış" />
        </button>
      )}
      <ul>
        {[...keywords.filter(isFound), ...keywords.filter((word) => !isFound(word))].map((word) => (
          <Entry key={word.id} word={word} />
        ))}
      </ul>
    </div>
  );
}
