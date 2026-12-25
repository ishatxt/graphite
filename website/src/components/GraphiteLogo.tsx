interface GraphiteLogoProps {
  size?: number;
  className?: string;
}

export function GraphiteLogo({ size = 24, className = '' }: GraphiteLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7"
        fill="#1e1e1e"
        stroke="#333333"
        strokeWidth="1.2"
      />
      <path
        d="M16 6L24.5 11V21L16 26L7.5 21V11L16 6Z"
        stroke="#a882ff"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M16 6V16M16 16L24.5 11M16 16L7.5 11M16 16V26"
        stroke="#7c3aed"
        strokeWidth="1.25"
        strokeOpacity="0.8"
      />
      <circle cx="16" cy="16" r="2.2" fill="#a882ff" />
    </svg>
  );
}
