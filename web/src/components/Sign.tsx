import { compassWord } from '../engine/routing';
import { fmtMinutes } from '../lib/format';

interface Props {
  destination: string;
  metres: number;
  seconds: number;
  /** Degrees clockwise from the top of the map. */
  heading: number;
  muted?: boolean;
}

/** A directional campus sign: the arrow points the way the route first leaves the start, on the map. */
export function DestinationSign({ destination, metres, seconds, heading, muted }: Props) {
  const km = metres >= 1000;
  const minutes = fmtMinutes(seconds / 60);
  const [mNum, mUnit] = km ? [(metres / 1000).toFixed(2), 'km'] : [String(Math.round(metres)), 'm'];
  const [tNum, ...tRest] = minutes.split(' ');
  return (
    <div className={`sign${muted ? ' is-muted' : ''}`} role="group" aria-label={`Route to ${destination}: ${km ? mNum + ' kilometres' : mNum + ' metres'}, ${minutes} walk, heading ${compassWord(heading)} on the map`}>
      <div className="sign-face">
        <svg className="sign-arrow" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true" style={{ transform: `rotate(${heading}deg)` }}>
          <path d="M24 3 L41 23 H30 V45 H18 V23 H7 Z" />
        </svg>
        <div className="sign-text">
          <p className="sign-dest">{destination}</p>
          <p className="sign-figures" aria-hidden="true">
            <span className="sign-num">{mNum}</span><span className="sign-unit">{mUnit}</span>
            <span className="sign-sep" />
            <span className="sign-num">{tNum}</span><span className="sign-unit">{tRest.join(' ') || 'min'} walk</span>
          </p>
        </div>
      </div>
    </div>
  );
}
