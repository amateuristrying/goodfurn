export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <g fill="#e9b949">
        {Array.from({ length: 8 }, (_, i) => (
          <ellipse key={i} cx="32" cy="14" rx="6.5" ry="12" transform={`rotate(${i * 45} 32 32)`} />
        ))}
      </g>
      <circle cx="32" cy="32" r="10" fill="#6b4022" />
      <circle cx="32" cy="32" r="10" fill="none" stroke="#3b2414" strokeWidth="1.5" strokeDasharray="1.5 2.5" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark"><Logo size={26} /><span>Good<b>Furn</b></span></span>
  );
}
