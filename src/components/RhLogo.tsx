import { useId } from 'react';

interface RhLogoProps {
  inactive?: boolean;
  hasGlow?: boolean;
  size?: number;
  className?: string;
}

const RA_R_PATH =
  'M0 5.389V7.22h4.617l.74-.014a1.6 1.6 0 0 1 .262.008c.061.008.146.024.201.035s.082.015.135.031a2.4 2.4 0 0 1 .44.182 3 3 0 0 1 .312.191 2 2 0 0 1 .25.213c.047.046.1.1.143.147s.076.086.113.138.08.118.111.176q.048.087.08.154c.022.046.043.088.069.153a3 3 0 0 1 .181.672 3 3 0 0 1 .03.453 4 4 0 0 1-.026.357 3 3 0 0 1-.037.225c-.015.066-.03.114-.045.168l-.049.18a2 2 0 0 1-.168.392 2 2 0 0 1-.117.188 6 6 0 0 1-.185.24 2 2 0 0 1-.184.21 3.6 3.6 0 0 1-.43.32 2 2 0 0 1-.234.12 1 1 0 0 1-.182.07 1 1 0 0 1-.199.022l-.174.01.41.726 3.24 5.623 1.823-.007-3.06-5.5q.045-.031.099-.073a2 2 0 0 0 .125-.113c.049-.048.106-.107.158-.162a2 2 0 0 0 .143-.164c.044-.058.086-.123.127-.18.04-.058.08-.109.117-.166q.056-.084.111-.19a8 8 0 0 0 .244-.497 2.5 2.5 0 0 0 .16-.508c.02-.082.033-.157.05-.235q.023-.118.044-.255a4 4 0 0 0 .03-.3c.006-.105.007-.216.01-.316.002-.1.004-.189.003-.297a7 7 0 0 0-.013-.36 4 4 0 0 0-.041-.376 3 3 0 0 0-.075-.34 6 6 0 0 0-.095-.31 4 4 0 0 0-.112-.297 4 4 0 0 0-.164-.348 4 4 0 0 0-.181-.303 4 4 0 0 0-.19-.273A3 3 0 0 0 8.4 6.8a7 7 0 0 0-.25-.246 5 5 0 0 0-.304-.266 4 4 0 0 0-.272-.195 4 4 0 0 0-.271-.168 4 4 0 0 0-.729-.32 6 6 0 0 0-.424-.124 3 3 0 0 0-.345-.062 4 4 0 0 0-.272-.022H.217L.035 5.39zM.013 7.678C0 7.676 0 7.674 0 9.494v9.104h1.813V9.506c1.12 0 2.241 0 2.816.002s.605.007.629.015a.1.1 0 0 1 .05.034.2.2 0 0 1 .03.056.4.4 0 0 1 .023.147.4.4 0 0 1-.01.084.2.2 0 0 1-.029.062.2.2 0 0 1-.06.055.3.3 0 0 1-.108.027 2 2 0 0 1-.183.006l-.264.002H2.26v8.6h1.826v-4.573l2.633 4.575h1.927l-3.814-6.711h.365a1 1 0 0 0 .164-.01 3 3 0 0 0 .29-.05 2 2 0 0 0 .265-.089q.125-.05.234-.103.105-.052.196-.115a1.8 1.8 0 0 0 .336-.31c.05-.06.1-.129.144-.189.043-.058.08-.107.113-.166a2 2 0 0 0 .098-.2 3 3 0 0 0 .078-.208 1.5 1.5 0 0 0 .078-.418 4 4 0 0 0-.002-.521 6 6 0 0 0-.02-.24 3 3 0 0 0-.025-.184 1 1 0 0 0-.044-.18 2 2 0 0 0-.086-.21 2 2 0 0 0-.106-.186 3 3 0 0 0-.137-.19 2 2 0 0 0-.136-.148 1 1 0 0 0-.143-.11 4 4 0 0 0-.205-.124 2 2 0 0 0-.207-.106 2 2 0 0 0-.24-.078 2 2 0 0 0-.207-.047l-.127-.018H.076z';

const SEGA_H_PATH =
  'M12.20 5.389h1.82v13.209h-1.82z M22.18 5.389h1.82v13.209h-1.82z M14.47 5.389h1.82v4.56h3.62v-4.56h1.82v6.38h-7.26z M14.47 12.219h7.26v6.379h-1.82v-4.559h-3.62v4.559h-1.82z';

export function RhLogo({
  inactive = false,
  hasGlow = false,
  size = 20,
  className = '',
}: RhLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const blueId = `rh-blue-${uid}`;
  const goldId = `rh-gold-${uid}`;

  const stateClasses = [
    'rh-logo shrink-0',
    inactive ? 'is-inactive' : '',
    inactive && hasGlow ? 'has-glow' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={stateClasses}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={blueId}
          x1="0"
          y1="5.39"
          x2="0"
          y2="18.6"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#8AB8F8" />
          <stop offset="45%" stopColor="#2E80F2" />
          <stop offset="100%" stopColor="#0958CA" />
        </linearGradient>
        <linearGradient
          id={goldId}
          x1="0"
          y1="5.39"
          x2="0"
          y2="18.6"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#ECCD7A" />
          <stop offset="50%" stopColor="#D49B1A" />
          <stop offset="100%" stopColor="#B88004" />
        </linearGradient>
      </defs>
      <path fill={`url(#${blueId})`} d={RA_R_PATH} />
      <path fill={`url(#${goldId})`} d={SEGA_H_PATH} />
    </svg>
  );
}

interface RhWordmarkProps {
  inactive?: boolean;
  hasGlow?: boolean;
}

function RhLetter({
  kind,
  inactive,
  hasGlow,
}: {
  kind: 'r' | 'h';
  inactive: boolean;
  hasGlow: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gid = `rh-wm-${kind}-${uid}`;
  const isR = kind === 'r';
  const cls = [
    'rh-logo rh-wm-letter',
    isR ? 'rh-wm-r' : 'rh-wm-h',
    inactive ? 'is-inactive' : '',
    inactive && hasGlow ? 'has-glow' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <svg
      className={cls}
      viewBox={isR ? '0 5.39 11.2 13.21' : '11.2 5.39 12.8 13.21'}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="5.39" x2="0" y2="18.6" gradientUnits="userSpaceOnUse">
          {isR ? (
            <>
              <stop offset="0%" stopColor="#8AB8F8" />
              <stop offset="45%" stopColor="#2E80F2" />
              <stop offset="100%" stopColor="#0958CA" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#ECCD7A" />
              <stop offset="50%" stopColor="#D49B1A" />
              <stop offset="100%" stopColor="#B88004" />
            </>
          )}
        </linearGradient>
      </defs>
      <path fill={`url(#${gid})`} d={isR ? RA_R_PATH : SEGA_H_PATH} />
    </svg>
  );
}

/** R + etro + H + elper. Fechado = idêntico ao símbolo RH; aberto (settings) = RetroHelper. */
export function RhWordmark({ inactive = false, hasGlow = false }: RhWordmarkProps) {
  return (
    <span className="rh-wordmark">
      <RhLetter kind="r" inactive={inactive} hasGlow={hasGlow} />
      <span className="rh-wm-reveal">
        <span className="rh-wm-text"><span>etro</span></span>
      </span>
      <RhLetter kind="h" inactive={inactive} hasGlow={hasGlow} />
      <span className="rh-wm-reveal">
        <span className="rh-wm-text"><span>elper</span></span>
      </span>
    </span>
  );
}
