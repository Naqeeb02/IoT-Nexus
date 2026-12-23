import { type LabDevice, type LabKey } from "@nexus/shared";
import "./lab.css";

export function LabScene({
  lab,
  devices,
  paused,
  select,
}: {
  lab: LabKey;
  devices: LabDevice[];
  paused: boolean;
  select: (type: string) => void;
}) {
  const device = (type: string) => devices.find((d) => d.type === type);
  const on = (type: string, state = "ON") => {
    const d = device(type);
    return d?.confirmed && d.value === state;
  };
  const lit = on("lamp"),
    open = on("lock", "UNLOCKED"),
    motion = device("motion")?.value === 1;
  const water = device("water")?.value;
  const level = typeof water === "number" ? water : null;
  const alarm = on("buzzer"),
    pump = on("pump");
  const target = (type: string) => ({
    role: "button",
    tabIndex: 0,
    "aria-label": "Inspect " + type,
    onClick: () => select(type),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        select(type);
      }
    },
  });
  const room = lab !== "water";
  return (
    <svg
      viewBox="0 0 660 330"
      className={"lab-scene " + (paused ? "is-paused" : "")}
      aria-label="Interactive simulation"
      role="group"
    >
      <defs>
        <linearGradient id="lab-wall" x2="0" y2="1">
          <stop stopColor={lit ? "#355671" : "#172e4e"} />
          <stop offset="1" stopColor="#10223e" />
        </linearGradient>
        <linearGradient id="lab-water" x2="0" y2="1">
          <stop stopColor="#44e6da" />
          <stop offset="1" stopColor="#0874c4" />
        </linearGradient>
        <linearGradient id="lab-beam" x2="0" y2="1">
          <stop stopColor="#ffe697" stopOpacity=".48" />
          <stop offset="1" stopColor="#ffe697" stopOpacity="0" />
        </linearGradient>
        <pattern
          id="lab-grid"
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="2" cy="2" r="1.1" fill="#98c2fa" opacity=".17" />
        </pattern>
        <clipPath id="tank-clip">
          <rect x="226" y="59" rx="20" width="224" height="212" />
        </clipPath>
      </defs>
      <rect width="660" height="330" fill="url(#lab-wall)" />
      <rect width="660" height="330" fill="url(#lab-grid)" />
      <path d="M0 262H660V330H0Z" fill="#091b31" />
      <path
        d="M0 262H660M0 300H660M140 262L50 330M270 262L240 330M390 262L420 330M520 262L610 330"
        stroke="#304762"
        fill="none"
      />
      {room && (
        <>
          <g {...target("lamp")} data-testid="lamp-art" data-on={lit}>
            {[180, 465].map((x) => (
              <g key={x} transform={"translate(" + x + " 0)"}>
                <path d="M-42 0V25M42 0V25" stroke="#7e96b7" strokeWidth="3" />
                {lit && (
                  <path d="M-63 36H63L165 270H-165Z" fill="url(#lab-beam)" />
                )}
                <rect
                  x="-70"
                  y="21"
                  width="140"
                  height="15"
                  rx="7"
                  fill="#8ca4bf"
                />
                <rect
                  x="-64"
                  y="27"
                  width="128"
                  height="11"
                  rx="5"
                  fill={lit ? "#fff1b1" : "#486483"}
                />
              </g>
            ))}
          </g>
          <g {...target("motion")} transform="translate(603 78)">
            <circle r="20" fill="#102442" stroke="#8aa9ce" strokeWidth="3" />
            <circle r="9" fill={motion ? "#56ead1" : "#617699"} />
            {[25, 34, 43].map((r) => (
              <path
                key={r}
                d={`M${-r} 3 Q${-r} ${r} -3 ${r}`}
                fill="none"
                stroke={motion ? "#56ead1" : "#526582"}
                strokeWidth="3"
              />
            ))}
          </g>
        </>
      )}
      {lab === "classroom" && (
        <>
          <g {...target("temperature")}>
            <rect
              x="64"
              y="84"
              width="288"
              height="139"
              rx="8"
              fill="#315476"
              stroke="#9eb7c8"
              strokeWidth="4"
            />
            <rect
              x="72"
              y="92"
              width="272"
              height="123"
              rx="4"
              fill="#133d46"
            />
            <text x="97" y="132" fill="#96e1d6" fontSize="14" letterSpacing="3">
              ROOM CLIMATE
            </text>
            <text x="94" y="184" fill="white" fontWeight="600" fontSize="42">
              {typeof device("temperature")?.value === "number"
                ? Number(device("temperature")?.value).toFixed(1)
                : "—"}{" "}
              °C
            </text>
            <path d="M80 221H337" stroke="#c8dcdf" strokeWidth="6" />
            <path d="M277 215H301" stroke="#ffda82" strokeWidth="6" />
          </g>
          <g
            {...target("fan")}
            transform="translate(469 145)"
            data-testid="fan-art"
            data-on={on("fan")}
          >
            <circle r="78" fill="#11243c" stroke="#6584ae" strokeWidth="5" />
            <circle r="68" stroke="#375574" fill="none" strokeWidth="2" />
            <g className={on("fan") ? "lab-spin" : ""}>
              {[0, 90, 180, 270].map((angle) => (
                <path
                  key={angle}
                  transform={"rotate(" + angle + ")"}
                  d="M-6 -6 Q-30 -58 6 -61 Q39 -59 22 -35 L7 -6Z"
                  fill={on("fan") ? "#55e3d1" : "#8ea8c4"}
                />
              ))}
            </g>
            <circle r="15" fill="#203c5f" stroke="#d7eafa" strokeWidth="5" />
          </g>
          {[39, 250, 461].map((x) => (
            <g key={x} transform={"translate(" + x + " 0)"}>
              <path
                d="M14 257V309M151 257V309"
                stroke="#6586a9"
                strokeWidth="9"
              />
              <rect width="165" height="15" rx="5" y="247" fill="#cb976a" />
              <path d="M0 247L15 233H150L165 247" fill="#f1c08e" />
              <rect
                x="42"
                y="269"
                rx="8"
                width="80"
                height="47"
                fill="#3266ac"
                stroke="#4e90db"
                strokeWidth="3"
              />
            </g>
          ))}
        </>
      )}
      {lab === "home" && (
        <>
          <g {...target("lock")} data-testid="lock-art" data-open={open}>
            <rect
              x="62"
              y="60"
              width="166"
              height="211"
              rx="5"
              fill="#95adc8"
            />
            <rect x="70" y="68" width="150" height="203" fill="#08182f" />
            <path
              d={open ? "M70 68L151 91V291L70 271Z" : "M70 68H220V271H70Z"}
              fill="#805846"
              stroke="#be9272"
              strokeWidth="3"
            />
            <g transform={open ? "translate(129 179)" : "translate(191 170)"}>
              <path
                d={
                  open
                    ? "M-10 0V-12A10 10 0 0 1 10 -12"
                    : "M-10 0V-12A10 10 0 0 1 10 -12V0"
                }
                fill="none"
                stroke="#fff"
                strokeWidth="5"
              />
              <rect
                x="-17"
                y="-2"
                width="34"
                height="29"
                rx="5"
                fill={open ? "#39dbc0" : "#ffc36f"}
              />
              <circle cy="11" r="4" fill="#152946" />
            </g>
          </g>
          <g {...target("rfid")} transform="translate(256 135)">
            <rect
              width="66"
              height="84"
              rx="10"
              fill="#11263d"
              stroke="#6996ce"
              strokeWidth="3"
            />
            {[9, 18, 27].map((r) => (
              <path
                key={r}
                d={`M19 ${36 - r} Q${19 + 2 * r} 36 19 ${36 + r}`}
                stroke="#5ce0cb"
                fill="none"
                strokeWidth="3"
              />
            ))}
            <text x="14" y="76" fontSize="14" fill="#dcecff">
              RFID
            </text>
          </g>
          <g
            {...target("buzzer")}
            data-testid="alarm-art"
            data-on={alarm}
            transform="translate(390 100)"
          >
            <circle r="36" fill="#0f1c34" stroke="#627fa3" strokeWidth="4" />
            <circle
              r="23"
              className={alarm ? "lab-pulse" : ""}
              fill={alarm ? "#ff586a" : "#63728f"}
            />
            <path
              d="M-12 -6H12M-12 1H12M-12 8H12"
              stroke="#192944"
              strokeWidth="4"
            />
          </g>
          <rect
            x="362"
            y="178"
            width="247"
            height="87"
            rx="24"
            fill="#3265aa"
          />
          <rect
            x="350"
            y="216"
            width="270"
            height="61"
            rx="19"
            fill="#24518e"
          />
          <path
            d="M386 236H584"
            stroke="#5789cf"
            strokeWidth="28"
            strokeLinecap="round"
          />
          <rect x="405" y="190" width="52" height="40" rx="9" fill="#53bfbb" />
          <rect x="520" y="190" width="54" height="40" rx="9" fill="#eaba7d" />
        </>
      )}
      {lab === "water" && (
        <>
          <path
            d="M0 225H80M150 225H182V33H337V71M453 245H660"
            stroke="#6889a9"
            fill="none"
            strokeWidth="20"
            strokeLinejoin="round"
          />
          {pump && (
            <path
              className="lab-flow"
              d="M0 225H182V33H337V150"
              stroke="#49e6df"
              strokeWidth="7"
              strokeDasharray="15 10"
              fill="none"
            />
          )}
          <g {...target("water")}>
            <rect
              x="220"
              y="53"
              width="236"
              height="224"
              rx="26"
              fill="#0e2439"
              stroke="#90b6ce"
              strokeWidth="6"
            />
            <g clipPath="url(#tank-clip)">
              {level !== null && (
                <rect
                  data-testid="tank-fill"
                  className="lab-fill"
                  style={{
                    transform: "translateY(" + 212 * (1 - level / 100) + "px)",
                  }}
                  x="226"
                  y="59"
                  height="212"
                  width="224"
                  fill="url(#lab-water)"
                  stroke="#aaf8ff"
                  strokeWidth="4"
                />
              )}
            </g>
            {[20, 50, 95].map((n) => (
              <g key={n} transform={"translate(0 " + (271 - 2.12 * n) + ")"}>
                <path
                  d="M226 0H450"
                  stroke="#eefaff"
                  opacity=".5"
                  strokeDasharray="4 6"
                />
                <text x="473" y="6" fontSize="17" fill="#c4ddf5">
                  {n}%
                </text>
              </g>
            ))}
            <rect
              x="274"
              y="133"
              width="128"
              height="55"
              rx="14"
              fill="#12253c"
              opacity=".9"
            />
            <text
              x="338"
              y="171"
              textAnchor="middle"
              fontSize="30"
              fontWeight="bold"
              fill="white"
            >
              {level === null ? "—" : level.toFixed(1) + "%"}
            </text>
          </g>
          <g
            {...target("pump")}
            transform="translate(108 225)"
            data-testid="pump-art"
            data-on={pump}
          >
            <circle r="50" fill="#183b61" stroke="#719ac6" strokeWidth="5" />
            <g className={pump ? "lab-spin" : ""}>
              <path
                d="M0 -34L13 -5L34 0L5 13L0 34L-13 5L-34 0L-5 -13Z"
                fill={pump ? "#46edd1" : "#a2b7cf"}
              />
            </g>
            <text
              y="78"
              textAnchor="middle"
              fontSize="16"
              fill="#c9dfee"
              letterSpacing="3"
            >
              PUMP
            </text>
          </g>
        </>
      )}
    </svg>
  );
}
