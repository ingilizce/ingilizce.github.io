import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { useGame } from '../stores/game';
import { useWorld } from '../stores/world';
import still from './still.webp';
import stillTall from './still-tall.webp';
import table from './still-table.webp';

// three.js is large: words and controls must not wait for it.
const World = lazy(() => import('../scenes/World'));

/** If the 3D forest cannot run, pictures of it take its place. */
class WorldBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    useWorld.setState({ hasFailed: true });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The forest behind everything. It stays mounted, so the camera can travel from the walk into the meeting. */
export default function Backdrop() {
  const isMap = useGame((s) => s.screen === 'map');
  // WebGL cannot draw while the page is prerendered.
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => setIsMounted(true), []);
  return (
    <div className="world">
      {isMap ? (
        <picture>
          <source srcSet={stillTall.src} media="(max-aspect-ratio: 4/5)" />
          <img className="still" src={still.src} fetchPriority="high" alt="" />
        </picture>
      ) : (
        <img className="still" src={table.src} alt="" />
      )}
      <WorldBoundary>
        <Suspense fallback={null}>
          {isMounted && <World />}
        </Suspense>
      </WorldBoundary>
    </div>
  );
}
