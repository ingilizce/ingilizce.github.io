import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { Bilingual } from '../game/schema';
import { useGame } from '../stores/game';
import Icon from './Icon';
import { useMenuBack } from './Sections';
import { T } from './text';

const FILE_NAME = 'ingilizce-progress.json';

const SAVED: Bilingual = { en: 'File saved.', tr: 'Dosya kaydedildi.' };
const RESTORED: Bilingual = { en: 'Your progress is back.', tr: 'İlerlemen geri geldi.' };
const NOT_VALID: Bilingual = {
  en: 'This is not a progress file. Nothing has changed.',
  tr: 'Bu bir ilerleme dosyası değil. Hiçbir şey değişmedi.',
};
const DELETED: Bilingual = { en: 'Your progress is deleted.', tr: 'İlerlemen silindi.' };

/** Progress lives in this browser only, so it can be taken along as a file. */
export default function Saves() {
  const { exportProgress, importProgress, resetProgress } = useGame.getState();
  const [note, setNote] = useState<Bilingual | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const reset = useRef<HTMLButtonElement>(null);

  const hasAsked = useRef(false);
  useEffect(() => {
    if (isAsking) keep.current?.focus();
    else if (hasAsked.current) reset.current?.focus();
    hasAsked.current = isAsking;
  }, [isAsking]);

  const save = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([exportProgress()], { type: 'application/json' }));
    link.download = FILE_NAME;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setNote(SAVED);
  };
  const load = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const chosen = input.files?.[0];
    if (!chosen) return;
    setNote(importProgress(await chosen.text()) ? RESTORED : NOT_VALID);
    // Choosing the same file again must count as a change.
    input.value = '';
  };
  const close = () => setIsAsking(false);
  useMenuBack(isAsking, close);

  // The same element all the time, or a screen reader would not say what is new in it.
  const status = (
    <p key="status" role="status" className="whole-row" data-wood={note ? 'pale' : undefined}>
      {note && <T {...note} />}
    </p>
  );
  if (isAsking)
    return (
      <>
        <p id="reset-question" className="whole-row" data-wood="light">
          <T
            en="Delete everything you have learned here? You cannot undo this."
            tr="Buradaki bütün ilerlemen silinsin mi? Bunu geri alamazsın."
          />
        </p>
        <button ref={keep} type="button" className="menu-item" data-wood="teal" aria-describedby="reset-question" onClick={close}>
          <Icon name="back" />
          <span>
            <T en="Keep it" tr="Kalsın" />
          </span>
        </button>
        <button
          type="button"
          className="menu-item"
          data-wood="dark"
          aria-describedby="reset-question"
          onClick={() => {
            resetProgress();
            setNote(DELETED);
            close();
          }}
        >
          <Icon name="wrong" />
          <span>
            <T en="Delete" tr="Sil" />
          </span>
        </button>
        {status}
      </>
    );
  return (
    <>
      <p className="whole-row" data-wood="light">
        <T
          en="It is saved in this browser only. Save a file to keep it safe or move it to another device."
          tr="Yalnızca bu tarayıcıda kayıtlı. Kaybetmemek ya da başka bir cihaza taşımak için dosya olarak kaydet."
        />
      </p>
      <button type="button" className="menu-item" data-wood="light" onClick={save}>
        <Icon name="save" />
        <span>
          <T en="Save to a file" tr="Dosyaya kaydet" />
        </span>
      </button>
      <button type="button" className="menu-item" data-wood="light" onClick={() => file.current?.click()}>
        <Icon name="repeat" />
        <span>
          <T en="Load a file" tr="Dosyadan yükle" />
        </span>
      </button>
      <button
        ref={reset}
        type="button"
        className="menu-item"
        data-wood="light"
        onClick={() => {
          setNote(null);
          setIsAsking(true);
        }}
      >
        <Icon name="leaf" />
        <span>
          <T en="Start from zero" tr="Sıfırdan başla" />
        </span>
      </button>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={load} />
      {status}
    </>
  );
}
