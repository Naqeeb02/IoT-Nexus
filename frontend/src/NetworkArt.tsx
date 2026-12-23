import {
  Radio,
  Cloud,
  Wifi,
  Thermometer,
  Lightbulb,
  Microchip,
} from "lucide-react";

// An illustrative network, kept separate from the live status indicators.
export function NetworkArt() {
  const nodes = [
    { x: 98, y: 151, Icon: Thermometer },
    { x: 260, y: 54, Icon: Cloud },
    { x: 479, y: 117, Icon: Wifi },
    { x: 495, y: 305, Icon: Lightbulb },
    { x: 138, y: 342, Icon: Radio },
  ];
  return (
    <svg
      className="w-full overflow-visible"
      viewBox="0 0 590 418"
      aria-hidden="true"
    >
      <defs>
        <pattern id="grid" width="64" height="36" patternUnits="userSpaceOnUse">
          <path
            d="M0 18 32 0 64 18 32 36Z"
            fill="none"
            stroke="currentColor"
            strokeWidth=".65"
          />
          <circle cx="32" cy="0" r="2" fill="currentColor" />
        </pattern>
        <radialGradient id="fade">
          <stop offset=".55" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </radialGradient>
        <mask id="soft">
          <ellipse cx="295" cy="225" rx="360" ry="233" fill="url(#fade)" />
        </mask>
        <linearGradient id="chip" x2="1" y2=".7">
          <stop stopColor="#51c6f7" />
          <stop offset=".52" stopColor="#2274f3" />
          <stop offset="1" stopColor="#1048c3" />
        </linearGradient>
        <linearGradient id="side">
          <stop stopColor="#459dff" />
          <stop offset=".5" stopColor="#1452c5" />
          <stop offset=".51" stopColor="#0c3c9e" />
          <stop offset="1" stopColor="#072967" />
        </linearGradient>
        <linearGradient id="edge">
          <stop stopColor="#62f0dd" />
          <stop offset="1" stopColor="#0fb3c3" />
        </linearGradient>
        <filter id="blur" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="13" />
        </filter>
      </defs>
      <path
        d="M-65 -10H650V470H-65Z"
        fill="url(#grid)"
        mask="url(#soft)"
        className="text-blue-300/70 dark:text-blue-400/40"
      />
      <g strokeLinecap="round" strokeLinejoin="round" fill="none">
        {[
          "M98 166v57l107 61 95-54",
          "M260 77l-55 31 102 60v56",
          "M479 137l-66 38v50l-113 6",
          "M495 320l-61 35-130-76v-56",
          "M138 359l73 40 99-56V239",
        ].map((d, i) => (
          <g key={i}>
            <path
              d={d}
              stroke={i % 2 ? "#14b8b1" : "#3888f7"}
              strokeWidth="3"
            />
            <path
              d={d}
              stroke="white"
              strokeDasharray="3 10"
              strokeWidth="1.5"
            />
          </g>
        ))}
      </g>
      {[
        [98, 223],
        [205, 108],
        [413, 175],
        [434, 355],
        [310, 343],
      ].map(([x, y]) => (
        <circle
          key={x}
          cx={x}
          cy={y}
          fill="#0fc4af"
          stroke="white"
          strokeWidth="2"
          r="5"
        />
      ))}
      {nodes.map(({ x, y, Icon }, i) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <ellipse
            cy="34"
            rx="43"
            ry="20"
            filter="url(#blur)"
            fill="#1863cd"
            opacity=".27"
          />
          <path
            d="M-47 0v14q0 6 7 10l33 18q7 4 14 0l33-18q7-4 7-10V0"
            fill={i % 2 ? "url(#edge)" : "url(#chip)"}
          />
          <path
            d="M-40-6 -7-24Q0-28 7-24L40-6Q54 2 40 10L7 28Q0 32-7 28L-40 10Q-54 2-40-6"
            fill="var(--surface)"
            stroke="#85bffc"
            strokeWidth="1.5"
          />
          <Icon
            x="-17"
            y="-25"
            size={34}
            strokeWidth={2}
            color={i % 2 ? "#09acac" : "#3986f7"}
          />
        </g>
      ))}
      <g transform="translate(301 193)">
        <ellipse
          cy="98"
          rx="103"
          ry="49"
          fill="#1359b1"
          filter="url(#blur)"
          opacity=".25"
        />
        {[54, 28, 0].map((offset, i) => (
          <g key={offset} transform={`translate(0 ${offset})`}>
            <path
              d="M-113 0v17q0 7 12 14l89 50q12 7 24 0l89-50q12-7 12-14V0"
              fill={i === 1 ? "url(#edge)" : "url(#side)"}
            />
            <path
              d="M-101-10 -12-60Q0-67 12-60L101-10Q125 3 101 16L12 66Q0 73-12 66L-101 16Q-125 3-101-10"
              fill={i === 2 ? "url(#chip)" : "#96ddff"}
              stroke="#abebff"
              strokeWidth="2"
            />
            {[24, 34, 44].map((p) => (
              <circle
                key={p}
                cx={p}
                cy={78 - p * 0.56}
                r="2.4"
                fill="#acfff6"
              />
            ))}
          </g>
        ))}
        <g transform="matrix(.93 .52 -.93 .52 0 0)" stroke="white">
          <rect
            x="-49"
            y="-49"
            width="98"
            height="98"
            rx="12"
            fill="none"
            opacity=".45"
          />
          <Microchip
            x="-35"
            y="-35"
            size={70}
            color="white"
            strokeWidth={1.6}
          />
        </g>
      </g>
    </svg>
  );
}
