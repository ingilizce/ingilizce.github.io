import { useEffect, type RefObject } from 'react';
import { MAX_NAME } from '../game/name';
import type { Gap } from '../game/recall';
import { addLetter, hasTyped, nameWith, removeLetter, tidy } from '../input/spelling';
import { isPadUsed, usePad } from '../stores/pad';
import Icon from './Icon';
import { Key } from './Pad';
import { T } from './text';

type Field = RefObject<HTMLElement | null>;
type KeysProps = { rows: string[]; lang: string; onLetter: (letter: string) => void; onDelete: () => void; canDelete: boolean; field: Field };

const ENGLISH = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const TURKISH = ['qwertyuıopğü', 'asdfghjklşi', 'zxcvbnmöç-', ' '];
/** Near the middle, so that no letter is far away. */
const START = 'g';

/** Letters for those who have only a gamepad in their hands. */
function Keys({ rows, lang, onLetter, onDelete, canDelete, field }: KeysProps) {
  // Whoever goes on with the keyboard goes on in the field.
  useEffect(
    () => () => {
      if (!isPadUsed() && field.current?.isConnected && matchMedia('(pointer: fine)').matches) field.current.focus({ preventScroll: true });
    },
    [field],
  );
  return (
    <div className="pad-keys" role="group" aria-label="Letters" lang={lang}>
      {rows.map((row, i) => (
        <div key={row}>
          {[...row].map((letter) => (
            <button key={letter} type="button" className={letter === ' ' ? 'pad-key pad-key--wide' : 'pad-key'} data-pad-first={letter === START ? '' : undefined} onClick={() => onLetter(letter)}>
              {letter === ' ' ? <T en="Space" tr="Boşluk" /> : letter}
            </button>
          ))}
          {/* Beside the space bar, or after the middle row */}
          {i === (rows.at(-1) === ' ' ? rows.length - 1 : 1) && (
            <button type="button" className="pad-key pad-key--delete" data-pad-delete="" aria-disabled={!canDelete} onClick={() => canDelete && onDelete()}>
              <Icon name="back" />
              <span className="sr-only">
                <T en="Delete the last letter" tr="Son harfi sil" />
              </span>
              <Key pad="b" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

type Props = { draft: string; onDraft: (draft: string) => void; field: Field };

/** For the name tag, with the letters of Turkish. */
export function NameKeys({ draft, onDraft, field }: Props) {
  const isUsed = usePad((s) => s.isUsed);
  if (!isUsed) return null;
  return (
    <Keys
      rows={TURKISH}
      lang="tr"
      field={field}
      canDelete={draft.length > 0}
      onLetter={(letter) => [...draft].length < MAX_NAME && onDraft(nameWith(draft, letter))}
      onDelete={() => onDraft([...draft].slice(0, -1).join(''))}
    />
  );
}

/** For a phrase from memory: only the holes are left to fill, because everything else is on the screen already. */
export function RecallKeys({ gaps, draft, onDraft, field }: Props & { gaps: Gap[] }) {
  const isUsed = usePad((s) => s.isUsed);
  const shown = gaps.filter(({ isOpen }) => isOpen).length;
  useEffect(() => {
    if (isUsed && (!draft || hasTyped(draft, gaps) || shown)) onDraft(tidy(draft, gaps));
  }, [isUsed, shown]);
  if (!isUsed) return null;
  return (
    <Keys
      rows={ENGLISH}
      lang="en"
      field={field}
      canDelete={hasTyped(draft, gaps)}
      onLetter={(letter) => onDraft(addLetter(draft, gaps, letter))}
      onDelete={() => onDraft(removeLetter(draft, gaps))}
    />
  );
}
