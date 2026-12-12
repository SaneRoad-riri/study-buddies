// "Mochi", the study bunny. Colors follow the chosen theme.
export function Mascot({ size = 48, mood = "happy" }: { size?: number; mood?: "happy" | "sleepy" | "wow" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <ellipse cx="22" cy="14" rx="6" ry="13" fill="var(--soft)" stroke="var(--accent-ink)" strokeWidth="2.5" transform="rotate(-12 22 14)" />
      <ellipse cx="42" cy="14" rx="6" ry="13" fill="var(--soft)" stroke="var(--accent-ink)" strokeWidth="2.5" transform="rotate(12 42 14)" />
      <ellipse cx="22" cy="15" rx="2.5" ry="8" fill="var(--peach)" transform="rotate(-12 22 15)" />
      <ellipse cx="42" cy="15" rx="2.5" ry="8" fill="var(--peach)" transform="rotate(12 42 15)" />
      <ellipse cx="32" cy="40" rx="22" ry="19" fill="#fffdf9" stroke="var(--accent-ink)" strokeWidth="2.5" />
      {mood === "sleepy" ? (
        <>
          <path d="M21 38q3 3 6 0" stroke="#2b2733" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <path d="M37 38q3 3 6 0" stroke="#2b2733" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="24" cy="38" r={mood === "wow" ? 3.6 : 3} fill="#2b2733" />
          <circle cx="40" cy="38" r={mood === "wow" ? 3.6 : 3} fill="#2b2733" />
          <circle cx="25" cy="37" r="1" fill="white" />
          <circle cx="41" cy="37" r="1" fill="white" />
        </>
      )}
      <ellipse cx="18" cy="45" rx="4" ry="2.5" fill="#f7b6c2" opacity="0.8" />
      <ellipse cx="46" cy="45" rx="4" ry="2.5" fill="#f7b6c2" opacity="0.8" />
      {mood === "wow" ? (
        <ellipse cx="32" cy="46" rx="2.5" ry="3" fill="#2b2733" />
      ) : (
        <path d="M29 44q3 3 6 0" stroke="#2b2733" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      )}
    </svg>
  );
}
