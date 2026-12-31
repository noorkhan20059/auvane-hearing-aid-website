import { useEffect, useRef } from 'react';

interface SoundWaveIconProps {
  playing: boolean;
}

export function SoundWaveIcon({ playing }: SoundWaveIconProps) {
  const pathRef = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    const reduced =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let raf = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const path = pathRef.current;
      if (!path) return;
      if (!playing) {
        path.setAttribute('d', 'M 1 8 L 31 8');
        return;
      }
      if (reduced) {
        path.setAttribute('d', 'M 1 8 Q 8.5 3, 16 8 T 31 8');
        return;
      }
      const t = (now - start) * 0.0055;
      let d = '';
      for (let i = 0; i <= 24; i++) {
        const x = 1 + (i / 24) * 30;
        const env = Math.sin((i / 24) * Math.PI);
        const y = 8 + Math.sin(i * 0.55 - t) * 4.5 * env;
        d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(2)}` : ` L ${x.toFixed(1)} ${y.toFixed(2)}`;
      }
      path.setAttribute('d', d);
      raf = window.requestAnimationFrame(draw);
    };

    if (playing && !reduced) {
      raf = window.requestAnimationFrame(draw);
    } else {
      draw(start);
    }

    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [playing]);

  return (
    <svg
      viewBox="0 0 32 16"
      width="32"
      height="16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 auvane-sound-wave"
    >
      <path
        ref={pathRef}
        d="M 1 8 L 31 8"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
