'use client';

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, MeshStandardMaterial } from 'three';
import { PLOTS, type BuildingState, type Plot } from '../../lib/city/model';
import { BUILDING_COLOR, IDENTITY_COLOR } from './palette';

type Props = { plot: Plot; state: BuildingState; selected: boolean; focused: boolean; reducedMotion: boolean; onSelect: (plot: Plot) => void };

/** Procedural buildings; the shape identifies the agent, the glow and label give the state. */
function Shape({ plot, material }: { plot: Plot; material: (key: string) => React.ReactNode }) {
  switch (plot) {
    case 'atlas':
      return (
        <>
          <mesh position={[0, 1.1, 0]}><boxGeometry args={[3, 2.2, 3]} />{material('base')}</mesh>
          <mesh position={[0, 3.2, 0]}><boxGeometry args={[2, 2, 2]} />{material('mid')}</mesh>
          <mesh position={[0, 4.7, 0]}><octahedronGeometry args={[0.7]} />{material('glow')}</mesh>
        </>
      );
    case 'scout':
      return (
        <>
          <mesh position={[0, 0.7, 0]}><boxGeometry args={[3.4, 1.4, 2.6]} />{material('base')}</mesh>
          <mesh position={[0, 1.4, 0]}><sphereGeometry args={[1.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />{material('glow')}</mesh>
        </>
      );
    case 'echo':
      return (
        <>
          <mesh position={[0, 0.4, 0]}><boxGeometry args={[2.2, 0.8, 2.2]} />{material('base')}</mesh>
          <mesh position={[0, 2.8, 0]}><cylinderGeometry args={[0.35, 0.6, 4.2, 12]} />{material('mid')}</mesh>
          <mesh position={[0, 5.2, 0]}><torusGeometry args={[0.6, 0.12, 8, 24]} />{material('glow')}</mesh>
        </>
      );
    case 'treasury':
      return (
        <>
          <mesh position={[0, 0.3, 0]}><boxGeometry args={[3.4, 0.6, 2.4]} />{material('base')}</mesh>
          {[-1.2, -0.4, 0.4, 1.2].map((x) => (
            <mesh key={x} position={[x, 1.2, 0.8]}><cylinderGeometry args={[0.16, 0.16, 1.2, 10]} />{material(`col${x}`)}</mesh>
          ))}
          <mesh position={[0, 1.4, -0.2]}><boxGeometry args={[3, 1.6, 1.4]} />{material('mid')}</mesh>
          <mesh position={[0, 2.35, 0]}><boxGeometry args={[3.6, 0.3, 2.6]} />{material('glow')}</mesh>
        </>
      );
  }
}

/** World-space height of each building's label anchor. */
export const LABEL_HEIGHT: Record<Plot, number> = { atlas: 5.6, scout: 3.2, echo: 6, treasury: 3 };

export function Building({ plot, state, selected, focused, reducedMotion, onSelect }: Props) {
  const { x, z } = PLOTS[plot];
  const glow = useRef<MeshStandardMaterial>(null);
  const group = useRef<Group>(null);
  const color = BUILDING_COLOR[state];
  // Identity accent on the building; state on the ground ring and label. Failure turns the accent rose.
  const accent = state === 'failed' ? BUILDING_COLOR.failed : IDENTITY_COLOR[plot];
  const animate = !reducedMotion && (state === 'active' || state === 'awaiting_payment' || focused);

  useFrame(({ clock }) => {
    const pulse = animate ? 0.6 + 0.5 * Math.sin(clock.elapsedTime * 3) : state === 'idle' ? 0.15 : 0.55;
    if (glow.current) glow.current.emissiveIntensity = pulse;
    if (group.current) group.current.position.y = selected ? 0.15 : 0;
  });

  // Each shape has exactly one glow part; the rest only tint toward the state color.
  const material = (key: string) => key === 'glow'
    ? <meshStandardMaterial key={key} ref={glow} color={accent} emissive={accent} emissiveIntensity={0.5} />
    : <meshStandardMaterial key={key} color={key === 'mid' ? '#2a3550' : '#1f2940'} metalness={0.25} roughness={0.65} />;

  return (
    <group position={[x, 0, z]}>
      <group
        ref={group}
        onClick={(event) => { event.stopPropagation(); onSelect(plot); }}
        onPointerOver={(event) => { event.stopPropagation(); document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = ''; }}
      >
        <Shape plot={plot} material={material} />
      </group>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.3, selected ? 2.7 : 2.55, 48]} />
        <meshBasicMaterial color={state === 'idle' && !selected ? '#3a4660' : color} transparent opacity={selected ? 0.95 : 0.6} />
      </mesh>
    </group>
  );
}
