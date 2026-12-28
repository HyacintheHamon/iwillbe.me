import React from "react";
import Svg, {
  Circle,
  Ellipse,
  G,
  Path,
  Rect,
  Defs,
  LinearGradient,
  Stop,
} from "react-native-svg";
import { C } from "./ui";
import type { interestState } from "./journey";

type Stage = ReturnType<typeof interestState>;

export function Compass({
  size = 38,
  dark = false,
}: {
  size?: number;
  dark?: boolean;
}) {
  const ink = dark ? "#FF914D" : C.gold;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessible={false}>
      <Circle cx="32" cy="32" r="27" stroke={ink} strokeWidth="2" fill="none" />
      {[0, 90, 180, 270].map((a) => (
        <Path
          key={a}
          rotation={a}
          origin="32, 32"
          d="M32 6L32 10"
          stroke={ink}
          strokeWidth="2"
          strokeLinecap="round"
        />
      ))}
      <Path d="M47 14L37 36L17 50L27 28Z" fill={ink} />
      <Path d="M37 36L17 50L27 28Z" fill={dark ? "#FCD397" : "#442C1F"} />
      <Circle cx="32" cy="32" r="3" fill={dark ? C.ink : "#FFF5DC"} />
    </Svg>
  );
}
function Fir({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <G transform={`translate(${x},${y}) scale(${scale})`}>
      <Ellipse cy="2" rx="13" ry="3" fill="#746543" opacity={0.17} />
      <Path d="M-1 0L-2 -18L2 -19L1 0Z" fill="#785231" />
      <Path
        d="M-2 -7C-15 -6 -10 -21 -7 -28Q-4 -46 0 -45C4 -45 7 -30 8 -25C14 -10 8 -6 -2 -7Z"
        fill="#637340"
      />
      <Path
        d="M-2 -7C-14 -7 -10 -21 -7 -28Q-4 -46 0 -45L3 -29L0 -31Z"
        fill="#90A55D"
      />
      <Path
        d="M0 -7L0 -30M0 -15L-4 -20M0 -20L4 -25"
        stroke="#514F2A"
        strokeWidth="1.25"
        fill="none"
      />
    </G>
  );
}
export function TrailTile() {
  return (
    <Svg width="100%" height={102} viewBox="0 0 160 102" accessible={false}>
      <Path
        d="M88 8C50 26 142 30 110 45C79 60 11 54 46 79C69 94 119 66 137 87"
        stroke="#F6CB95"
        strokeWidth="11"
        fill="none"
        strokeLinecap="round"
      />
      <Fir x={39} y={49} scale={0.96} />
      <Fir x={123} y={34} scale={0.74} />
      <Fir x={88} y={77} scale={0.65} />
      <Circle
        cx={137}
        cy={87}
        r={8}
        fill={C.gold}
        stroke="#FFF"
        strokeWidth={2}
      />
    </Svg>
  );
}

function Crown({
  stage,
  finished,
  sprouted,
}: {
  stage: Stage;
  finished: number;
  sprouted: boolean;
}) {
  const winter = stage === "On pause";
  if (stage === "Want to try") {
    return sprouted ? (
      <G>
        <Path
          d="M0 0Q-3 -17 3 -32"
          stroke="#566136"
          strokeWidth="3"
          fill="none"
        />
        <Path d="M0 -15Q-22 -13 -25 -34Q-3 -33 0 -15" fill="#738946" />
        <Path d="M2 -25Q3 -46 28 -44Q25 -24 2 -25" fill="#92AB58" />
        <Path
          d="M0 -15L-18 -29M2 -25L21 -40"
          stroke="#4F6735"
          strokeWidth="1.2"
          fill="none"
        />
        {finished > 0 && (
          <Path d="M0 -6Q6 -21 19 -17Q13 -4 0 -6" fill="#517342" />
        )}
      </G>
    ) : (
      <G>
        <Path d="M-8 -3Q-7 -16 8 -13Q12 1 -8 -3" fill="#96643D" />
        <Path d="M-6 -4L5 -11" stroke="#E4BC8D" strokeWidth="1.3" />
      </G>
    );
  }
  const scale =
    stage === "From time to time" ? 0.6 : stage === "Into it" ? 0.8 : 1;
  const clusters = [
    [-32, -48, 19],
    [-20, -68, 23],
    [6, -75, 23],
    [29, -62, 21],
    [32, -42, 17],
    [-7, -51, 28],
    [7, -44, 23],
  ];
  return (
    <G transform={`scale(${scale * (1 + 0.07 * Math.tanh(finished / 2))})`}>
      {!winter &&
        clusters.map(([x, y, r], i) => (
          <Circle
            key={i}
            cx={x}
            cy={y}
            r={r}
            fill={
              [
                "#778342",
                "#9B9D47",
                "#95A14A",
                "#7D9143",
                "#687D3E",
                "#89923D",
                "#7E8C40",
              ][i]
            }
          />
        ))}
      <Path
        d="M-11 0 Q-3 -3 -5 -20 L-17 -33 L-25 -37 L-19 -37 L-28 -56 L-12 -36L-3 -31L-2 -65L3 -42L12 -49L22 -72L17 -51L32 -59L16 -43L4 -31L6 -19Q4 -6 12 0L1 -2Z"
        fill={winter ? "#806955" : "#80562E"}
      />
      <Path d="M0 -2Q-4 -18 1 -34L3 -10L6 -1" fill="#AD7F49" />
      {winter ? (
        <G stroke="#908175" strokeWidth="2" strokeLinecap="round" fill="none">
          <Path d="M-22 -45L-38 -52L-36 -65M-3 -48L-16 -57L-19 -75M-1 -54L9 -74M20 -54L29 -69M-8 -23L-31 -28" />
          <Path
            d="M-38 -53L-26 -48M-32 -29L-20 -27M29 -57L22 -53"
            stroke="#FFF"
            strokeWidth="4"
          />
        </G>
      ) : (
        <G>
          {[
            [4, -77],
            [-19, -63],
            [24, -55],
            [-33, -48],
            [7, -58],
            [34, -41],
            [-5, -40],
          ].map(([x, y], i) => (
            <Ellipse
              key={i}
              cx={x}
              cy={y}
              rx="6"
              ry="2.8"
              rotation={i % 2 ? 34 : -32}
              origin={`${x},${y}`}
              fill="#BEC271"
              opacity={0.72}
            />
          ))}
          {Array.from(
            { length: Math.min(16, finished + (stage === "All in" ? 3 : 0)) },
            (_, i) => {
              const x = 34 * Math.cos(2.4 * i) * Math.sqrt(((i % 8) + 1) / 8),
                y = -59 + 24 * Math.sin(2.4 * i);
              return (
                <G key={i} transform={`translate(${x},${y})`}>
                  <Path
                    d="M0 -2Q4 -7 4 0Q8 4 2 4Q-2 9 -3 3Q-9 -1 -4 -2Q-3 -7 0 -2"
                    fill={i % 2 ? "#FFE2A3" : "#FAECCC"}
                  />
                  <Circle r="1.9" fill="#DB7430" />
                </G>
              );
            },
          )}
        </G>
      )}
    </G>
  );
}
export function LoopTree({
  stage,
  finished,
  walked,
  count = 5,
  size = 145,
  you = false,
  here: marker = walked,
}: {
  stage: Stage;
  finished: number;
  walked: number;
  count?: number;
  size?: number;
  you?: boolean;
  here?: number;
}) {
  const stones = Math.max(4, count);
  return (
    <Svg
      width={size}
      height={size * 0.8}
      viewBox="0 0 190 152"
      accessible={false}
    >
      <Ellipse
        cx="95"
        cy="111"
        rx="79"
        ry="23"
        fill="none"
        stroke="#FFF1CF"
        strokeWidth="16"
      />
      <Ellipse cx="93" cy="113" rx="35" ry="8" fill="#9B7435" opacity=".21" />
      <G transform="translate(95,112)">
        <Crown
          stage={stage}
          finished={finished}
          sprouted={walked + finished > 0}
        />
      </G>
      {Array.from({ length: stones }, (_, i) => {
        const angle = Math.PI * (0.03 + (0.94 * i) / (stones - 1)),
          x = 95 - 79 * Math.cos(angle),
          y = 111 + 24 * Math.sin(angle);
        const here = you && marker === i;
        return (
          <G key={i}>
            <Ellipse cx={x} cy={y + 2} rx="11" ry="5.6" fill="#BC9668" />
            <Ellipse
              cx={x}
              cy={y}
              rx="11"
              ry="5.6"
              fill={i < walked ? "#826244" : "#FFEBCB"}
              stroke="#AF8C5D"
              strokeWidth="1.5"
            />
            {here && (
              <Circle
                cx={x}
                cy={y - 3}
                r="8"
                fill={C.gold}
                stroke="white"
                strokeWidth="2"
              />
            )}
          </G>
        );
      })}
    </Svg>
  );
}

export function Horizon() {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 390 204"
      preserveAspectRatio="none"
      accessible={false}
    >
      <Defs>
        <LinearGradient id="mist" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor="#F8F6F2" />
          <Stop offset=".54" stopColor="#FFF3DD" />
          <Stop offset="1" stopColor="#F5DDA6" />
        </LinearGradient>
      </Defs>
      <Rect width="390" height="204" fill="url(#mist)" />
      <Path
        d="M0 121Q39 114 90 140 T190 131 Q214 115 253 127 T390 118V204H0"
        fill="#E6DDBF"
      />
      <Path d="M0 151Q38 124 105 149 T220 151 T390 154V204H0" fill="#CDD2A8" />
      <Path d="M0 165Q72 158 126 186Q263 151 390 178V204H0" fill="#D9D99B" />
      <Fir x={25} y={186} scale={0.65} />
      <Fir x={350} y={176} scale={0.5} />
      <Fir x={364} y={181} scale={0.72} />
      <Path
        d="M206 168 Q156 181 238 204L152 204 Q118 182 192 167Z"
        fill="#C1A16F"
        opacity=".4"
      />
      <Path
        d="M193 149Q254 157 206 168 Q156 181 232 204L158 204 Q122 182 192 167Q251 157 193 149"
        fill="#FFE9BD"
      />
      <Path
        d="M0 138Q46 127 103 145 T212 136 T390 130"
        stroke="#FFF9EC"
        opacity=".52"
        strokeWidth="14"
        fill="none"
      />
    </Svg>
  );
}

// This cubic's coordinates also position the footprints exactly along the path.
export function TrailBend({ row, marks }: { row: number; marks: boolean[] }) {
  return (
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 390 160"
      preserveAspectRatio="none"
      accessible={false}
    >
      <G transform={row % 2 ? "translate(390,0) scale(-1,1)" : undefined}>
        <Rect width="390" height="161" fill={row % 2 ? "#DAD291" : "#D9D99B"} />
        <Path
          d="M0 107Q78 116 191 84 T390 60 V161H0Z"
          fill={row % 2 ? "#D9D99B" : "#DAD291"}
        />
        <Path
          d="M132 -21 L195 0 C378 62 378 98 195 160 L132 181"
          stroke="#C1A16F"
          strokeWidth="28"
          fill="none"
          opacity={0.4}
        />
        <Path
          d="M132 -21 L195 0 C378 62 378 98 195 160 L132 181"
          stroke="#FFE9BD"
          strokeWidth="24"
          fill="none"
        />
        <Fir x={359} y={103} scale={0.74} />
        <Fir x={368} y={129} scale={0.5} />
        <Path
          d="M76 22l3 5 4 -8 M47 102l-2 -6 -3 6 M283 55l-5 -7 1 7 M254 123l3 -4 3 6"
          fill="none"
          stroke="#A2A05E"
          strokeWidth={2}
          strokeLinecap="round"
        />
        {marks.map((orange, i) => {
          const t = (i + 1) / (marks.length + 1),
            u = 1 - t;
          const x = 195 + 549 * t * u + (i % 2 ? 4 : -4);
          const y = 3 * u * u * t * 62 + 3 * u * t * t * 99 + t * t * t * 161;
          return (
            <Ellipse
              key={i}
              cx={x}
              cy={y}
              rx={2.9}
              ry={4.5}
              rotation={138 * t - 69}
              origin={`${x},${y}`}
              fill={orange ? C.gold : "#29251E"}
            />
          );
        })}
      </G>
    </Svg>
  );
}
