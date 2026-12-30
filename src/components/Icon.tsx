const SPEAKER = 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z';
const PATHS = {
  repeat: 'M5 12a7 7 0 1 0 2.2-5.1M5 4.5v4h4',
  sound: `${SPEAKER}M15.5 9.2a4 4 0 0 1 0 5.6M18 6.7a7.5 7.5 0 0 1 0 10.6`,
  muted: `${SPEAKER}M16 9.5l5 5M21 9.5l-5 5`,
  music: 'M9 17.5V6l10-2v11.5M9 17.5a2.5 2.5 0 1 0-5 0a2.5 2.5 0 1 0 5 0M19 15.5a2.5 2.5 0 1 0-5 0a2.5 2.5 0 1 0 5 0',
  tree: 'M12 21v-7M12 3.5c-4 0-6 2.6-5.5 5.3C4 9.5 4 14.5 8 14.5h8c4 0 4-5 1.5-5.7C18 6.1 16 3.5 12 3.5',
  mic: 'M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3',
  map: 'M9 4.5L3.5 7v12.5L9 17l6 2.5 5.5-2.5V4.5L15 7zM9 4.5V17M15 7v12.5',
  leaf: 'M5 19c0-9 5-14 15-14c0 10-5 15-13 13M4 20L14 10',
  moon: 'M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10',
  menu: 'M4 7h16M4 12h16M4 17h16',
  tag: 'M4 8h16v11.5H4zM9.5 8V4.5h5V8M8 15.5h8M9.5 12h5',
  letter: 'M3.5 6.5h17v11.5h-17zM3.5 7l8.5 6.5L20.5 7',
  help: 'M9 9.3a3 3 0 1 1 4.4 2.6c-1 .6-1.4 1.1-1.4 2.3M12 18v.1',
  whole: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  more: 'M9 5.5l6.5 6.5L9 18.5',
  go: 'M5 12h14M13 6l6 6-6 6',
  language: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17M3.5 12h17M12 3.5c-4.6 5-4.6 12 0 17M12 3.5c4.6 5 4.6 12 0 17',
  back: 'M19 12H5M11 6l-6 6 6 6',
  right: 'M4.5 12.5l5 5 10-11',
  wrong: 'M6 6l12 12M18 6L6 18',
  almost: 'M4 10c2.7-3 5.3-3 8 0s5.3 3 8 0M4 16c2.7-3 5.3-3 8 0s5.3 3 8 0',
};

export default function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
