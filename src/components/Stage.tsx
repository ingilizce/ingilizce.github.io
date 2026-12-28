import { Component, Suspense, lazy, type ReactNode } from 'react';
import still from './still.webp';

// three.js is large: words and controls must not wait for it.
const Room = lazy(() => import('../scenes/Room'));

/** If the 3D room cannot run, a still of it takes its place. */
class RoomBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <img className="still" src={still.src} alt="" /> : this.props.children;
  }
}

/** The set: the picture, and what lies over it. */
export default function Stage({ children }: { children: ReactNode }) {
  return (
    <div className="stage">
      <div className="picture">
        <RoomBoundary>
          <Suspense fallback={null}>
            <Room />
          </Suspense>
        </RoomBoundary>
      </div>
      {children}
    </div>
  );
}
