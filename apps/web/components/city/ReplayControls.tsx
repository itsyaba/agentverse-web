'use client';

import { REPLAY_SPEEDS, type ReplaySpeed } from '../../lib/city/replay';

type Props = {
  cursor: number; total: number; playing: boolean; speed: ReplaySpeed;
  onPlay: () => void; onPause: () => void; onSpeed: (speed: ReplaySpeed) => void; onSeek: (cursor: number) => void; onReset: () => void;
};

/** Replay is read-only: it moves a cursor over stored events and never calls the API. */
export function ReplayControls({ cursor, total, playing, speed, onPlay, onPause, onSpeed, onSeek, onReset }: Props) {
  return (
    <div className="replay" role="group" aria-label="Replay controls">
      <button type="button" className="button button--quiet" onClick={playing ? onPause : onPlay} disabled={total === 0}>{playing ? 'Pause' : cursor >= total ? 'Play again' : 'Play'}</button>
      <button type="button" className="button button--quiet" onClick={onReset}>Reset</button>
      <label className="replay__speed">Speed
        <select className="field" value={speed} onChange={(e) => onSpeed(Number(e.target.value) as ReplaySpeed)}>
          {REPLAY_SPEEDS.map((value) => <option key={value} value={value}>{value}x</option>)}
        </select>
      </label>
      <input className="replay__scrub" type="range" min={0} max={total} value={cursor} aria-label="Replay position" onChange={(e) => onSeek(Number(e.target.value))} />
      <span className="muted small mono" data-testid="replay-position">{cursor} / {total}</span>
    </div>
  );
}
