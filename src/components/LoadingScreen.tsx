interface LoadingScreenProps {
  ready: boolean;
}

export function LoadingScreen({ ready }: LoadingScreenProps) {
  return (
    <div
      className={`auvane-loader${ready ? ' is-hidden' : ''}`}
      aria-hidden={ready}
      role="status"
      aria-label="Loading Auvane"
    >
      <svg
        className="auvane-loader-rings"
        viewBox="0 0 150 150"
        width="150"
        height="150"
        fill="none"
        aria-hidden="true"
      >
        <g className="auvane-loader-spin">
          <circle
            cx="75"
            cy="75"
            r="26"
            stroke="#ffd9c2"
            strokeWidth="1"
            strokeOpacity="0.9"
          />
          <circle
            cx="75"
            cy="75"
            r="46"
            stroke="#ffd9c2"
            strokeWidth="1"
            strokeDasharray="6 8"
            strokeOpacity="0.72"
          />
          <circle
            cx="75"
            cy="75"
            r="70"
            stroke="#ffd9c2"
            strokeWidth="1"
            strokeDasharray="14 10"
            strokeOpacity="0.48"
          />
        </g>
      </svg>
    </div>
  );
}
