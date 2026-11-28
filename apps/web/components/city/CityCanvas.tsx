'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import type { CityModel, Plot } from '../../lib/city/model';

// Three.js loads only in the browser and only when the city is shown.
const CityScene = dynamic(() => import('./CityScene'), { ssr: false, loading: () => <div className="city-canvas__msg">Loading city…</div> });

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);
    const listener = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }, []);
  return reduced;
}

export function CityCanvas(props: { model: CityModel; selected: Plot | null; onSelect: (plot: Plot | null) => void }) {
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const reducedMotion = useReducedMotion();
  useEffect(() => setWebgl(webglAvailable()), []);
  return (
    <div className="city-canvas" data-webgl={webgl === null ? 'checking' : String(webgl)}>
      {webgl === false
        ? <div className="city-canvas__msg">3D view needs WebGL, which this browser does not provide. The building list below shows the same state.</div>
        : webgl && <CityScene {...props} reducedMotion={reducedMotion} />}
    </div>
  );
}
