import type { Bilingual } from '../game/schema';
import { T } from './text';

const MEETING: { title: Bilingual; text: Bilingual }[] = [
  {
    title: { en: 'Listen', tr: 'Dinle' },
    text: { en: 'Work out what they really mean.', tr: 'Aslında ne demek istediklerini bul.' },
  },
  {
    title: { en: 'Build', tr: 'Kur' },
    text: {
      en: 'Tap or drag the pieces into order. Some pieces do not belong.',
      tr: 'Parçalara dokunarak ya da sürükleyerek cümleyi kur. Bazı parçalar fazladan.',
    },
  },
  {
    title: { en: 'Reply', tr: 'Cevap ver' },
    text: {
      en: 'Choose a line, or press the microphone and say it. People remember how you said it.',
      tr: 'Bir cümle seç ya da mikrofona basıp söyle. Nasıl söylediğin akıllarında kalır.',
    },
  },
];

/** How to walk. Which one is shown depends on the pointer. */
export function WalkKeys() {
  return (
    <>
      <span className="for-keys">
        <T
          en="Walk with W A S D or the arrow keys, or click where you want to go. Drag to look around, scroll to zoom."
          tr="W A S D ya da ok tuşlarıyla yürü veya gitmek istediğin yere tıkla. Etrafa bakmak için sürükle, yakınlaşmak için kaydır."
        />
      </span>
      <span className="for-thumbs">
        <T
          en="Tap where you want to go, or use the stick. Drag to look around, pinch to zoom."
          tr="Gitmek istediğin yere dokun ya da çubuğu kullan. Etrafa bakmak için sürükle, yakınlaşmak için iki parmağını aç."
        />
      </span>
    </>
  );
}

export default function Help() {
  return (
    <div className="help">
      <h3 data-wood="dark">
        <T en="In the forest" tr="Ormanda" />
      </h3>
      <p data-wood="light">
        <WalkKeys /> <T en="Your meeting is under the golden light." tr="Toplantın altın ışığın altında." />
      </p>
      <h3 data-wood="dark">
        <T en="In a meeting" tr="Toplantıda" />
      </h3>
      <dl>
        {MEETING.map(({ title, text }) => (
          <div key={title.en} data-wood="light">
            <dt>
              <T {...title} />
            </dt>
            <dd>
              <T {...text} />
            </dd>
          </div>
        ))}
      </dl>
      <p data-wood="light">
        <T
          en="The mark under each name shows how they feel about you. A phrase you miss comes back later."
          tr="İsimlerin altındaki işaret, sana karşı ne hissettiklerini gösterir. Kaçırdığın kalıp daha sonra yine karşına çıkar."
        />
      </p>
      <p data-wood="light">
        <T en="Tap a line marked TR or EN to see it in the other language." tr="TR ya da EN yazan bir cümleye dokunursan öbür dilde görürsün." />
      </p>
    </div>
  );
}
