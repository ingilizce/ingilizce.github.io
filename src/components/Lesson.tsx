import LessonUI from './LessonUI';
import Room from '../scenes/Room';

export default function Lesson() {
  return (
    <>
      <div className="stage">
        <Room />
      </div>
      <LessonUI />
    </>
  );
}
