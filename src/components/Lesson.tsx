import { Component, Suspense, lazy, useCallback, useState, type ReactNode } from 'react';
import LessonUI from './LessonUI';

// three.js is large: the words and controls should not wait for it.
const Room = lazy(() => import('../scenes/Room'));

/** The room explains its own WebGL problems; the controls only need to know that dragging is out. */
const hasWebGL = () => {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
};

/** If the room cannot even be loaded, the lesson goes on with sentences and buttons. */
class RoomBoundary extends Component<{ onFail: () => void; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function Lesson() {
  const [roomFailed, setRoomFailed] = useState(() => !hasWebGL());
  const onFail = useCallback(() => setRoomFailed(true), []);
  return (
    <>
      <div className="stage">
        <RoomBoundary onFail={onFail}>
          <Suspense fallback={null}>
            <Room onFail={onFail} />
          </Suspense>
        </RoomBoundary>
      </div>
      <LessonUI roomFailed={roomFailed} />
    </>
  );
}
