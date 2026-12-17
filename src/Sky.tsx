import { start, end } from './core/sun'

// A schematic Delhi skyline. The horizontal position follows the time slider.
export function Sky({ time }: { time: number }) {
  const t = (time - start) / (end - start)
  const x = 26 + 268 * t,
    y = 96 - 4 * 70 * t * (1 - t)
  return (
    <svg className="sky" viewBox="0 0 320 140" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#fffefb" />
          <stop offset=".73" stopColor="#fff0c4" />
          <stop offset="1" stopColor="#fcd689" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="#ffd361" stopOpacity=".68" />
          <stop offset="1" stopColor="#ffe9a1" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="orb" x2="0" y2="1">
          <stop stopColor="#ffd130" />
          <stop offset="1" stopColor="#ffa400" />
        </linearGradient>
        <g id="tree">
          <path d="M0 0v-10" stroke="currentColor" strokeWidth="2" />
          <path d="M-8-7q-5-4 0-8q1-5 7-4q5-5 9 2q6 1 3 7q-1 6-9 4q-5 3-10-1" />
        </g>
        <path
          id="flock"
          d="M0 0q4-1 6 3q1-4 5-5"
          strokeWidth="1.3"
          strokeLinecap="round"
          stroke="#86663a"
          fill="none"
        />
      </defs>
      <rect width="320" height="140" fill="url(#sky)" />
      <circle cx={x} cy={y} r={60} fill="url(#glow)" />
      <path
        d="M26 96Q160 -44 294 96"
        fill="none"
        stroke="#dca13b"
        strokeWidth="1.35"
        strokeDasharray="3 4"
      />
      <circle cx={x} cy={y} r={21} fill="#ffcb32" opacity=".18" />
      <circle cx={x} cy={y} r={15} fill="url(#orb)" />
      <g fill="#f3ca78">
        <path d="M0 110V91h12v8h9V85h8v6h11v12h25V96h13v-5h8v9h19V88h5v-7h6v7h3v16h10v-8h12v8h12V90h8v10h6v-4h21v-7h4v-6h7v5h3v16h33V92h8v-5h8v14h12V86h10v12h13V81h8v-6h5v6h3v21h18v38H0Z" />
        <path d="M134 99v-7a8 8 0 0 1 16 0v7M141 85v-4h2v4" />
      </g>
      <g fill="#dfaa53">
        <path d="M0 112h15v-9h17V99h7v13h42v-7h9v-9h8v4h6v15h19v-5h35v-7h20v12h17v-8h10v-7h9v10h34v-8h15v8h17v-7h15v7h25v30H0Z" />
        <path d="M54 112l4-27-2-1v-3h3l1-11-2-2v-2h3l1-10-2-1v-2h3l.5-8h4l.5 8h3v2l-2 1 1 10h3v2l-2 2 1 11h3v3l-2 1 4 27Z" />
        <path
          fillRule="evenodd"
          d="M220 112V87h-3v-5h5v-4h5v-3h17v3h5v4h5v5h-3v25h-10V99a5.5 5.5 0 0 0-11 0v13Z"
        />
        <path d="M223 84h25M60 83h11M62 68h7M64 54h3" stroke="#fbda86" strokeWidth="1.6" />
      </g>
      <g fill="#ba8139" color="#ba8139">
        {Array.from({ length: 30 }, (_, i) => (
          <use
            key={i}
            href="#tree"
            transform={`translate(${i * 11} ${126 + 5 * Math.sin(i * 2)}) scale(${0.54 + 0.34 * Math.cos(i)})`}
          />
        ))}
        <path d="M0 116q30 5 60 1t75 2t88-1t97 0v24H0Z" />
      </g>
      <path d="M0 126Q40 121 93 127T221 127T320 126V140H0" fill="#93602f" />
      <use href="#flock" x="168" y="69" />
      <use href="#flock" transform="translate(181 59)scale(.73)" />
      <use href="#flock" transform="translate(189 67)scale(.53)" />
    </svg>
  )
}
