import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { Bilingual } from '../game/schema';
import { useGame } from '../stores/game';
import Icon from './Icon';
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

  useEffect(() => {
    if (isAsking) keep.current?.focus();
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
  const close = () => {
    setIsAsking(false);
    reset.current?.focus();
  };

  return (
    <details className="saves">
      <summary data-wood="light">
        <Icon name="more" />
        <T en="Your progress" tr="İlerlemen" />
      </summary>
      <div className="saves-page" data-wood="light">
        <p>
          <T
            en="It is saved in this browser only. Save a file to keep it safe or move it to another device."
            tr="Yalnızca bu tarayıcıda kayıtlı. Kaybetmemek ya da başka bir cihaza taşımak için dosya olarak kaydet."
          />
        </p>
        <div className="row">
          <button type="button" className="plain" data-wood="dark" onClick={save}>
            <T en="Save to a file" tr="Dosyaya kaydet" />
          </button>
          <button type="button" className="plain" data-wood="dark" onClick={() => file.current?.click()}>
            <T en="Load a file" tr="Dosyadan yükle" />
          </button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={load} />
          <button
            ref={reset}
            type="button"
            className="plain" data-wood="dark"
            aria-expanded={isAsking}
            onClick={() => {
              setNote(null);
              setIsAsking(true);
            }}
          >
            <T en="Start from zero" tr="Sıfırdan başla" />
          </button>
        </div>
        {isAsking && (
          <div className="row" role="group" aria-labelledby="reset-question">
            <p id="reset-question">
              <T
                en="Delete everything you have learned here? You cannot undo this."
                tr="Buradaki bütün ilerlemen silinsin mi? Bunu geri alamazsın."
              />
            </p>
            <button ref={keep} type="button" data-back="" className="plain" data-wood="dark" onClick={close}>
              <T en="Keep it" tr="Kalsın" />
            </button>
            <button
              type="button"
              className="plain plain--danger" data-wood="dark"
              onClick={() => {
                resetProgress();
                setNote(DELETED);
                close();
              }}
            >
              <T en="Delete" tr="Sil" />
            </button>
          </div>
        )}
        <p role="status">{note && <T {...note} />}</p>
      </div>
    </details>
  );
}
