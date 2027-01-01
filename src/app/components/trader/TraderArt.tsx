/**
 * Hero illustration, drawn for this page in the style of the site's other
 * marketing artwork: two machines trading places. Decorative.
 */
function Machine({ x, accent }: { x: number; accent: string }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <rect y="24" width="118" height="196" rx="12" fill="#14335C" />
      <rect x="10" y="34" width="98" height="10" rx="4" fill={accent} />
      <rect x="10" y="52" width="70" height="126" rx="6" fill="#F1F5FA" />
      {[0, 1, 2, 3].map((row) => (
        <g key={row} transform={`translate(16 ${60 + row * 29})`}>
          {[0, 1, 2].map((i) => (
            <rect key={i} x={i * 20} width="15" height="18" rx="3" fill={(row + i) % 2 ? "#15803D" : accent} />
          ))}
          <path d="M-2 22h62" stroke="#DCE5F0" strokeWidth="2" />
        </g>
      ))}
      <rect x="88" y="62" width="20" height="28" rx="3" fill="#00152E" />
      <rect x="92" y="67" width="12" height="6" rx="1.5" fill={accent} />
      <rect x="91" y="100" width="14" height="22" rx="3" fill="#0A2342" />
      <rect x="18" y="188" width="54" height="18" rx="4" fill="#0A2342" />
      <rect x="12" y="220" width="14" height="6" rx="2" fill="#0A2342" />
      <rect x="92" y="220" width="14" height="6" rx="2" fill="#0A2342" />
    </g>
  );
}

export default function TraderArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 440 250" fill="none" className={className} aria-hidden="true" data-testid="trader-art">
      <ellipse cx="220" cy="229" rx="206" ry="8" fill="#0A2342" />
      <Machine x={24} accent="#22C55E" />
      <Machine x={298} accent="#BBF7D0" />
      <g stroke="#22C55E" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M172 102h84m-20-18 20 18-20 18" />
      </g>
      <g stroke="#DCE5F0" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M268 158h-84m20-18-20 18 20 18" />
      </g>
    </svg>
  );
}
