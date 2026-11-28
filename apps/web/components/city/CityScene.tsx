'use client';

import { OrbitControls, OrthographicCamera } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import { Vector3 } from 'three';
import { PLOTS, PLOT_ORDER, type CityModel, type Plot } from '../../lib/city/model';
import { money } from '../../lib/format';
import { Building, LABEL_HEIGHT } from './Building';
import { ApprovalBeacon, DataRoute, Packet, PaymentRoute, paymentArc } from './DataRoute';
import { PAYMENT_TEXT, STATE_TEXT } from './palette';

type Props = { model: CityModel; selected: Plot | null; onSelect: (plot: Plot | null) => void; reducedMotion: boolean };
type Anchors = Map<string, { el: HTMLElement; position: Vector3 }>;

const RUNNING = new Set(['planning', 'running', 'awaiting_approval']);

/** Projects label anchors to screen space every frame by writing transforms directly; no React state per frame. */
function LabelProjector({ anchors }: { anchors: RefObject<Anchors> }) {
  const scratch = useRef(new Vector3());
  useFrame(({ camera, size }) => {
    for (const { el, position } of anchors.current.values()) {
      const v = scratch.current.copy(position).project(camera);
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      el.style.visibility = v.z > 1 || v.z < -1 ? 'hidden' : 'visible';
    }
  });
  return null;
}

/** Render-only: everything comes from the pure model; no fetches or side effects here. */
export default function CityScene({ model, selected, onSelect, reducedMotion }: Props) {
  const anchors = useRef<Anchors>(new Map());
  const anchor = (key: string, position: Vector3) => (el: HTMLElement | null) => {
    if (el) anchors.current.set(key, { el, position });
    else anchors.current.delete(key);
  };
  const linked = new Set(model.links.map((link) => `${link.from}>${link.to}`));
  const running = RUNNING.has(model.missionStatus);
  const treasury = PLOTS.treasury;

  return (
    <>
      <Canvas dpr={[1, 1.75]} gl={{ antialias: true, powerPreference: 'low-power' }} frameloop={reducedMotion ? 'demand' : 'always'}
        onPointerMissed={() => onSelect(null)} aria-label="Mission city">
        <color attach="background" args={['#080a12']} />
        <OrthographicCamera makeDefault position={[22, 22, 22]} zoom={21} near={-100} far={200} />
        <OrbitControls enableRotate enablePan enableZoom minZoom={14} maxZoom={80} maxPolarAngle={Math.PI / 2.3} minPolarAngle={Math.PI / 6} target={[0.5, 1.5, 0.5]} />
        <ambientLight intensity={0.55} />
        <directionalLight position={[10, 18, 6]} intensity={1.1} />
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[34, 30]} />
          <meshStandardMaterial color="#0d1322" roughness={1} />
        </mesh>
        <gridHelper args={[34, 34, '#1a2337', '#141b2b']} position={[0, 0.01, 0]} />
        {(['scout', 'echo', 'treasury'] as Plot[]).map((plot) => (
          <DataRoute key={plot} from={plot} to="atlas" active={linked.has(`${plot}>atlas`) || linked.has(`atlas>${plot}`)} />
        ))}
        {PLOT_ORDER.map((plot) => (
          <Building key={plot} plot={plot} state={model.buildings[plot].state} selected={selected === plot}
            focused={model.focus === plot} reducedMotion={reducedMotion} onSelect={onSelect} />
        ))}
        {model.payments.map((payment, index) => <PaymentRoute key={payment.intentId} payment={payment} index={index} reducedMotion={reducedMotion} />)}
        {model.packets.map((packet, index) => <Packet key={packet.artifactId} from={packet.from} index={index} moving={running} reducedMotion={reducedMotion} />)}
        {model.approvalPending && <ApprovalBeacon reducedMotion={reducedMotion} />}
        <LabelProjector anchors={anchors} />
      </Canvas>
      <div className="city-overlay" aria-hidden>
        {PLOT_ORDER.map((plot) => {
          const state = model.buildings[plot].state;
          return (
            <div key={plot} ref={anchor(`plot:${plot}`, new Vector3(PLOTS[plot].x, LABEL_HEIGHT[plot], PLOTS[plot].z))}
              className={`city-label city-label--${state}${selected === plot ? ' city-label--selected' : ''}`}>
              <strong>{PLOTS[plot].name}</strong><span>{STATE_TEXT[state]}</span>
            </div>
          );
        })}
        {model.payments.map((payment, index) => {
          const { mid } = paymentArc(payment, index);
          return (
            <div key={payment.intentId} ref={anchor(`pay:${payment.intentId}`, mid.setY(mid.y + 0.3))} className={`city-tag city-tag--${payment.state}`}>
              {PAYMENT_TEXT[payment.state]} · {money(payment.baseUnits, payment.decimals)}
            </div>
          );
        })}
        {model.approvalPending && (
          <div ref={anchor('beacon', new Vector3(treasury.x, 6, treasury.z))} className="city-tag city-tag--approval">approval needed</div>
        )}
      </div>
    </>
  );
}
