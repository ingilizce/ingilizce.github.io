import '../styles/sheet.css';
import type { ReactNode } from 'react';
import Pages from './Pages';

/** What you read in the lower half of the screen: as many pages as it takes, and the buttons, which are always there. */
export default function Sheet({ className, children, actions }: { className: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className={`sheet ${className}`}>
      <Pages isWhole>{children}</Pages>
      {actions}
    </div>
  );
}
