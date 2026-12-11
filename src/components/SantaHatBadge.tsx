import React from "react";

export function SantaHatBadge({
  className = "absolute -top-2.5 -right-1.5 w-6 h-5 rotate-12 pointer-events-none select-none print:hidden",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 40 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M8 22C9 12 16 5 26 6C30 6.5 32 10 31 14L27 22H8Z"
        fill="#D32F2F"
        stroke="#991B1B"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <rect
        x="5"
        y="20"
        width="25"
        height="6"
        rx="3"
        fill="#FFFFFF"
        stroke="#CBD5E1"
        strokeWidth="1"
      />
      <circle
        cx="33"
        cy="13.5"
        r="3.5"
        fill="#FFFFFF"
        stroke="#CBD5E1"
        strokeWidth="1"
      />
    </svg>
  );
}

export function HollyCornerBadge({
  className = "w-5 h-5 pointer-events-none select-none print:hidden",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 28 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M14 12C11 7 6 6 3 8C5 11 5 14 3 16C7 16 11 15 14 12Z"
        fill="#16A34A"
        stroke="#14532D"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path
        d="M14 12C17 7 22 6 25 8C23 11 23 14 25 16C21 16 17 15 14 12Z"
        fill="#15803D"
        stroke="#14532D"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <circle cx="14" cy="11.5" r="2.2" fill="#D32F2F" />
      <circle cx="12" cy="14" r="2" fill="#D32F2F" />
      <circle cx="16" cy="14" r="2" fill="#D32F2F" />
    </svg>
  );
}

const BULBS = [
  { cx: 45, cy: 11, color: "#D32F2F", delay: "0s" },
  { cx: 115, cy: 11, color: "#F59E0B", delay: "0.4s" },
  { cx: 195, cy: 11, color: "#16A34A", delay: "0.8s" },
  { cx: 265, cy: 11, color: "#38BDF8", delay: "1.2s" },
  { cx: 345, cy: 11, color: "#D32F2F", delay: "0.2s" },
  { cx: 415, cy: 11, color: "#F59E0B", delay: "0.6s" },
  { cx: 495, cy: 11, color: "#16A34A", delay: "1s" },
  { cx: 565, cy: 11, color: "#38BDF8", delay: "1.4s" },
  { cx: 645, cy: 11, color: "#D32F2F", delay: "0.3s" },
  { cx: 715, cy: 11, color: "#F59E0B", delay: "0.7s" },
  { cx: 795, cy: 11, color: "#16A34A", delay: "1.1s" },
  { cx: 865, cy: 11, color: "#38BDF8", delay: "1.5s" },
  { cx: 945, cy: 11, color: "#D32F2F", delay: "0.5s" },
  { cx: 1015, cy: 11, color: "#F59E0B", delay: "0.9s" },
  { cx: 1095, cy: 11, color: "#16A34A", delay: "1.3s" },
  { cx: 1165, cy: 11, color: "#38BDF8", delay: "0.1s" },
];

export function ChristmasGarlandHeader() {
  return (
    <div
      aria-hidden="true"
      className="absolute top-0 left-0 right-0 h-6 pointer-events-none select-none overflow-hidden print:hidden z-10"
    >
      <style>{`
        @keyframes sgaBulbGlow {
          0%, 100% { opacity: 0.65; }
          50% { opacity: 1; }
        }
      `}</style>
      <svg
        viewBox="0 0 1200 24"
        preserveAspectRatio="none"
        className="w-full h-full block"
      >
        <path
          d="M0,3 Q75,15 150,3 T300,3 T450,3 T600,3 T750,3 T900,3 T1050,3 T1200,3"
          fill="none"
          stroke="#1E293B"
          strokeWidth="1.6"
        />
        {BULBS.map((b, idx) => (
          <g key={idx}>
            <rect
              x={b.cx - 2}
              y={b.cy - 4}
              width="4"
              height="3.5"
              rx="0.8"
              fill="#334155"
            />
            <ellipse
              cx={b.cx}
              cy={b.cy + 3}
              rx="3.2"
              ry="4.5"
              fill={b.color}
              style={{
                animation: `sgaBulbGlow 2.4s ease-in-out ${b.delay} infinite`,
              }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
}
