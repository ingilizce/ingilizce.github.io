import type { Bilingual } from '../game/schema';
import Pages from './Pages';
import { MenuBody, Sections } from './Sections';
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
    title: { en: 'Remember', tr: 'Hatırla' },
    text: {
      en: 'Once you know a phrase well, you type it from memory. Ask for a word if you are stuck.',
      tr: 'İyi bildiğin bir kalıbı aklından yazarsın. Takılırsan bir kelime iste.',
    },
  },
  {
    title: { en: 'Reply', tr: 'Cevap ver' },
    text: {
      en: 'Choose a line, or press the microphone and say it. People remember how you said it.',
      tr: 'Bir cümle seç ya da mikrofona basıp söyle. Nasıl söylediğin akıllarında kalır.',
    },
  },
  {
    title: { en: 'Read the room', tr: 'Karşındakini tanı' },
    text: {
      en: 'Three good ways to say the same thing. Choose the one that works best with this person.',
      tr: 'Aynı şeyi söylemenin üç doğru yolu. Bu kişiye en uygun olanı seç.',
    },
  },
  {
    title: { en: 'Ask first', tr: 'Önce sor' },
    text: {
      en: 'Somebody wants a promise, but says it vaguely. Ask up to two questions, then decide what you can promise.',
      tr: 'Biri senden söz istiyor ama ne istediği tam belli değil. En fazla iki soru sor, sonra neye söz vereceğine karar ver.',
    },
  },
  {
    title: { en: 'Soften or sharpen', tr: 'Yumuşat ya da keskinleştir' },
    text: {
      en: 'Switch small pieces like “a bit” on and off and watch the face. Trying costs nothing. The face shows how hard it sounds, but not whether every piece fits.',
      tr: '“A bit” gibi küçük parçaları açıp kapat, karşındakinin yüzünü izle. Denemek bedava. Yüz ne kadar sert duyulduğunu gösterir, her parçanın yerinde olup olmadığını göstermez.',
    },
  },
  {
    title: { en: 'Save the moment', tr: 'Durumu toparla' },
    text: {
      en: 'After a bad answer you can try to put it right, twice in a meeting. Short and calm works best.',
      tr: 'Kötü bir cevaptan sonra durumu düzeltmeyi deneyebilirsin, bir toplantıda iki kere. Kısa ve sakin olan işe yarar.',
    },
  },
  {
    title: { en: 'Take the floor', tr: 'Söz al' },
    text: {
      en: 'They talk to each other, and nobody asks you. Listen for the moment when the turn is free, then get in. You find these conversations under “Places”.',
      tr: 'Kendi aralarında konuşurlar, sana soran olmaz. Sıranın boşaldığı anı yakala ve söze gir. Bu konuşmalar “Yerler” sayfasında.',
    },
  },
  {
    title: { en: 'Hidden interests', tr: 'Asıl mesele' },
    text: {
      en: 'Two colleagues say no, but not why. Ask what is behind it, then offer what helps, with an “if”. In “Places” this takes turns with “Take the floor”, and each leads to the other.',
      tr: 'İki iş arkadaşın hayır diyor ama nedenini söylemiyor. Arkasında ne olduğunu sor, sonra işe yarayacak şeyi “if” ile teklif et. “Yerler” sayfasında “Söz al” ile dönüşümlü çıkar, birinden ötekine geçebilirsin.',
    },
  },
];

/** How to walk. Which one is shown depends on the pointer, and on whether a gamepad is in use. */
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
      <span className="for-pads">
        <T
          en="Walk with the left stick, look around with the right one, zoom with the triggers."
          tr="Sol çubukla yürü, sağ çubukla etrafa bak, tetiklerle yakınlaş ya da uzaklaş."
        />
      </span>
    </>
  );
}

/** What there is to do on the walk. */
function InForest() {
  return (
    <>
      <p data-wood="light">
        <WalkKeys /> <T en="Your meeting is under the golden light." tr="Toplantın altın ışığın altında." />
      </p>
      <p data-wood="light">
        <T
          en="Glowing leaves carry useful words. Walk into one, put its word back together to keep it, then use your words with Greta, Pip and Otto. For every leaf you keep, a new one grows. Its colour tells you the type of word."
          tr="Parlayan yapraklarda işe yarar kelimeler yazıyor. Yaprağın üstüne yürü, kelimenin parçalarını yerine koy, yaprak senin olsun. Sonra kelimeyi Greta, Pip ve Otto ile konuşurken kullan. Aldığın her yaprağın yerine yeni bir yaprak çıkar. Yaprağın rengi kelimenin türünü gösterir."
        />
      </p>
      <p data-wood="light">
        <T
          en="Every leaf you keep is a step, and so is every word or phrase you use well, up to three times each. Twelve steps take you up a level. A mistake never takes you down."
          tr="Aldığın her yaprak bir adımdır. Yerinde kullandığın her kelime ve kalıp da öyle, her biri en çok üç kez. On iki adımda bir seviye atlarsın. Hata yapınca seviyen düşmez."
        />
      </p>
      <p data-wood="light">
        <T
          en="Three dots over a bush: somebody is talking behind it. Hide there, listen, and work out what they really mean."
          tr="Bir çalının üstünde üç nokta görürsen arkasında birileri konuşuyordur. Oraya saklan, dinle ve aslında ne demek istediklerini bul."
        />
      </p>
      <p data-wood="light">
        <T
          en="A tin can hangs on the rope post at the end of the bridge: a telephone with a bad line. Listen to a fast sentence without its words, and uncover only those you can't catch."
          tr="Köprünün ucundaki halat direğinde bir teneke kutu asılı: hattı cızırtılı bir telefon. Hızlı söylenen bir cümleyi yazısını görmeden dinle, sadece yakalayamadığın kelimeleri aç."
        />
      </p>
      <p data-wood="light">
        <T
          en="A parcel in the air shows who has a favour to ask, or who gets what you carry. You can always say no."
          tr="Havadaki paket, kimin senden bir ricası olduğunu ya da taşıdığın şeyin kime gideceğini gösterir. Her zaman hayır diyebilirsin."
        />
      </p>
      <p data-wood="light">
        <T
          en="An envelope in the air: somebody has a message for somebody else. The words are yours to choose. Keep every fact, leave the rudeness out, and later hear from the sender what came of it."
          tr="Havadaki zarf, birinin başka birine iletilecek bir sözü olduğunu gösterir. Nasıl söyleyeceğin sana kalmış: Bilgileri eksiksiz ilet, kabalığı yolda bırak. Sonucunu da daha sonra mesajın sahibinden dinle."
        />
      </p>
      <p data-wood="light">
        <T
          en="Now and then a neighbour asks you to walk with them. Answer, add something small and ask back, and the talk stays alive. When you have to go, give a reason and a kind word."
          tr="Ara sıra bir komşu seni yürüyüşe çağırır. Cevap ver, küçük bir şey ekle, sen de bir şey sor: Sohbet böyle canlı kalır. Gitmen gerekince bir sebep göster, bir de güzel söz söyle."
        />
      </p>
      <p data-wood="light">
        <T
          en="After a meeting, somebody may ask you for something. What you promise hangs on the rope beside the big stump: a tight knot for your word, a loose one for “I’ll try”. Get the thing from a neighbour and bring it to the stump, or say in good time that you need longer."
          tr="Toplantıdan sonra biri senden bir şey isteyebilir. Verdiğin söz büyük kütüğün yanındaki ipte asılı durur: Kesin sözün düğümü sıkı, “denerim”inki gevşektir. İstenen şeyi komşudan alıp kütüğe götür ya da yetişmeyecekse bunu vaktinde söyle."
        />
      </p>
      <p data-wood="light">
        <T
          en="You can play the whole game with a gamepad. Press any button and the signs on the screen change to its buttons. The stick or the cross chooses, the lower button presses, the right one goes back, and the menu button opens the menu."
          tr="Oyunun tamamını oyun koluyla oynayabilirsin. Bir tuşa basınca ekrandaki işaretler kolun tuşlarına döner. Çubuk ya da yön tuşları seçer, alttaki tuş basar, sağdaki geri döner, menü tuşu menüyü açar."
        />
      </p>
    </>
  );
}

function InConversation() {
  return (
    <>
      <ul>
        {MEETING.map(({ title, text }) => (
          <li key={title.en} data-wood="light">
            <strong>
              <T {...title} />
            </strong>
            <br />
            <T {...text} />
          </li>
        ))}
      </ul>
      <p data-wood="light">
        <T
          en="The mark under each name shows how they feel about you. A phrase you miss comes back later."
          tr="İsimlerin altındaki işaret, sana karşı ne hissettiklerini gösterir. Kaçırdığın kalıp daha sonra yine karşına çıkar."
        />
      </p>
      <p data-wood="light">
        <T en="Tap a line marked TR or EN to see it in the other language." tr="TR ya da EN yazan bir cümleye dokunursan öbür dilde görürsün." />
      </p>
    </>
  );
}

export default function Help() {
  return (
    <MenuBody>
      <Sections
        sections={[
          { id: 'forest', icon: 'tree', title: { en: 'In the forest', tr: 'Ormanda' }, content: <InForest /> },
          { id: 'conversation', icon: 'talk', title: { en: 'In a conversation', tr: 'Konuşurken' }, content: <InConversation /> },
        ]}
      />
    </MenuBody>
  );
}

const STEPS: Bilingual[] = [
  {
    en: '1. In Safari, tap the Share button. On newer iPhones it is behind the three dots.',
    tr: '1. Safari’de Paylaş düğmesine dokun. Yeni iPhone’larda üç noktanın altında.',
  },
  { en: '2. Choose “Add to Home Screen”. You may have to tap “View More” first.', tr: '2. “Ana Ekrana Ekle”yi seç. Göremezsen listenin devamını aç.' },
  { en: '3. Open the game from its new icon.', tr: '3. Oyunu yeni simgesinden aç.' },
  {
    en: 'There your progress starts from zero. To take it along, save it to a file under “Places and your progress” and load it there.',
    tr: 'Orada ilerlemen sıfırdan başlar. Yanında götürmek için “Yerler ve ilerlemen” sayfasında dosyaya kaydet, sonra orada yükle.',
  },
];

/** Safari on an iPhone gives the whole screen only to what is on the Home Screen. */
export function HomeScreenHelp() {
  return (
    <MenuBody>
      <Pages inMenu>
        <p data-wood="light">
          <T en="On an iPhone, the game fills the screen when you open it from your Home Screen." tr="iPhone’da oyun, Ana Ekran’dan açınca bütün ekranı kaplar." />
        </p>
        {STEPS.map((step) => (
          <p key={step.en} data-wood="light">
            <T {...step} />
          </p>
        ))}
      </Pages>
    </MenuBody>
  );
}
