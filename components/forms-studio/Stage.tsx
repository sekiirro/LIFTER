'use client';

/** Forms Studio on sample data, for `/showcase/forms-studio`. */
import { Room } from './Room';
import { SampleStudio } from './shared/sample';
import './styles';

export function Stage({ today, scene }: { today: string; scene: string }) {
  return (
    <SampleStudio key={scene} today={today} scene={scene}>
      <Room />
    </SampleStudio>
  );
}
