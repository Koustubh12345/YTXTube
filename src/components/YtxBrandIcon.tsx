interface YtxBrandIconProps {
  size?: number;
  className?: string;
}

export function YtxBrandIcon({ size = 30, className = '' }: YtxBrandIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill="#E8E8EC" fillOpacity="0.96" />
      <g transform="rotate(-7 32 32)">

        <path
          d="M11 26.2C11 24.4 12.6 23.1 14.3 23.6L19.5 25.1C20.4 25.4 21 26.2 21 27.1V37.9C21 38.8 20.4 39.6 19.5 39.9L14.3 41.4C12.6 41.9 11 40.6 11 38.8V26.2Z"
          fill="#FF0B37"
        />

        <rect x="20" y="17" width="33" height="30" rx="9" fill="#FF0B37" />

        <path
          d="M32.4 25.6C31.1 24.8 29.5 25.7 29.5 27.2V36.8C29.5 38.3 31.1 39.2 32.4 38.4L40.6 33.6C41.8 32.9 41.8 31.1 40.6 30.4L32.4 25.6Z"
          fill="#111114"
        />
      </g>
    </svg>
  );
}
