'use client';

import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Vector3, type Mesh } from 'three';
import { PLOTS, type PaymentVisual, type Plot } from '../../lib/city/model';
import { PAYMENT_COLOR } from './palette';

const point = (plot: Plot, lift = 0.25) => new Vector3(PLOTS[plot].x, lift, PLOTS[plot].z);

/** Arc from the treasury to the paid provider; stacked arcs are offset so several payments stay readable. */
export function paymentArc(payment: PaymentVisual, index: number): { start: Vector3; mid: Vector3; end: Vector3 } {
  const offset = (index % 3) * 0.35;
  const start = point('treasury', 0.4 + offset);
  const end = point(payment.to ?? 'atlas', 0.4 + offset);
  return { start, end, mid: start.clone().lerp(end, 0.5).setY(1.6 + offset) };
}

/** Faint road plus dependency link between two buildings. */
export function DataRoute({ from, to, active }: { from: Plot; to: Plot; active: boolean }) {
  const points = useMemo(() => [point(from, 0.06), point(to, 0.06)], [from, to]);
  return <Line points={points} color={active ? '#38bdf8' : '#2b3650'} lineWidth={active ? 2.2 : 1.4} transparent opacity={active ? 0.8 : 0.6} />;
}

/**
 * Treasury → provider payment path. Pending/approval/simulated are dashed and static;
 * only a confirmed payment animates gold particles. Each path carries a text label.
 */
export function PaymentRoute({ payment, index, reducedMotion }: { payment: PaymentVisual; index: number; reducedMotion: boolean }) {
  const { start, mid, end } = useMemo(() => paymentArc(payment, index), [payment, index]);
  const color = PAYMENT_COLOR[payment.state];
  const dashed = payment.state !== 'confirmed';
  const particles = useRef<Array<Mesh | null>>([]);

  useFrame(({ clock }) => {
    if (payment.state !== 'confirmed') return;
    particles.current.forEach((mesh, i) => {
      if (!mesh) return;
      const t = reducedMotion ? (i + 1) / 4 : (clock.elapsedTime * 0.35 + i / 3) % 1;
      const a = start.clone().lerp(mid, t);
      const b = mid.clone().lerp(end, t);
      mesh.position.copy(a.lerp(b, t));
    });
  });

  const curve = useMemo(() => {
    const pts: Vector3[] = [];
    for (let i = 0; i <= 20; i += 1) {
      const t = i / 20;
      pts.push(start.clone().lerp(mid, t).lerp(mid.clone().lerp(end, t), t));
    }
    return pts;
  }, [start, mid, end]);

  return (
    <group>
      <Line points={curve} color={color} lineWidth={payment.state === 'confirmed' ? 2.5 : 1.8} dashed={dashed} dashSize={0.35} gapSize={0.25} />
      {payment.state === 'confirmed'
        ? [0, 1, 2].map((i) => (
          <mesh key={i} ref={(m) => { particles.current[i] = m; }}>
            <sphereGeometry args={[0.16, 12, 8]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.2} />
          </mesh>
        ))
        : (
          <mesh position={mid}>
            {payment.state === 'failed' ? <boxGeometry args={[0.3, 0.3, 0.3]} /> : <sphereGeometry args={[0.18, 12, 8]} />}
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={payment.state === 'simulated' ? 0.2 : 0.8} wireframe={payment.state === 'simulated'} />
          </mesh>
        )}
    </group>
  );
}

/** Cyan information packet travelling from a provider to HQ while the mission runs; it rests at HQ afterwards. */
export function Packet({ from, index, moving, reducedMotion }: { from: Plot; index: number; moving: boolean; reducedMotion: boolean }) {
  const mesh = useRef<Mesh>(null);
  const start = useMemo(() => point(from, 0.5), [from]);
  const end = useMemo(() => point('atlas', 0.5 + index * 0.3), [index]);
  useFrame(({ clock }) => {
    if (!mesh.current) return;
    const t = moving && !reducedMotion ? (clock.elapsedTime * 0.4 + index * 0.37) % 1 : 1;
    mesh.current.position.copy(start.clone().lerp(end, t));
    mesh.current.rotation.y = clock.elapsedTime;
  });
  return (
    <mesh ref={mesh}>
      <boxGeometry args={[0.32, 0.32, 0.32]} />
      <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={0.9} />
    </mesh>
  );
}

/** Amber beacon above the treasury while a payment waits for the founder. */
export function ApprovalBeacon({ reducedMotion }: { reducedMotion: boolean }) {
  const mesh = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (mesh.current && !reducedMotion) mesh.current.scale.y = 1 + 0.25 * Math.sin(clock.elapsedTime * 4);
  });
  const { x, z } = PLOTS.treasury;
  return (
    <group position={[x, 0, z]}>
      <mesh ref={mesh} position={[0, 4.2, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 3, 8]} />
        <meshStandardMaterial color="#fbbf24" emissive="#fbbf24" emissiveIntensity={1.2} transparent opacity={0.85} />
      </mesh>
    </group>
  );
}
