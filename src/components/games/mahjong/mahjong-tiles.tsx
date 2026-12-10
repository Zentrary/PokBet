/**
 * Mahjong Siam — original SVG tile faces (no third-party art).
 * Every symbol is drawn as inline SVG so tiles stay crisp at any size and can
 * be tinted for the gold-frame → WILD transformation.
 */
"use client";

import type { MahjongSymbol } from "@/lib/mahjong";

const FACE = { w: 100, h: 120 };

type FaceProps = { className?: string };

function TileBase({
  children,
  gold,
  className,
}: FaceProps & { gold?: boolean; children?: React.ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${FACE.w} ${FACE.h}`}
      className={className}
      role="img"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`face-${gold ? "g" : "i"}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={gold ? "#fff6d8" : "#fffef8"} />
          <stop offset="0.55" stopColor={gold ? "#f7e2a0" : "#f4f0e4"} />
          <stop offset="1" stopColor={gold ? "#e3b95e" : "#ddd3bd"} />
        </linearGradient>
      </defs>
      <rect
        x="4"
        y="4"
        width={FACE.w - 8}
        height={FACE.h - 8}
        rx="12"
        fill={`url(#face-${gold ? "g" : "i"})`}
        stroke={gold ? "#b98a2c" : "#b9ac92"}
        strokeWidth="2.5"
      />
      <rect
        x="10"
        y="10"
        width={FACE.w - 20}
        height={FACE.h - 20}
        rx="8"
        fill="none"
        stroke={gold ? "#e8c264" : "#e6ddc9"}
        strokeWidth="1.5"
      />
      {children}
    </svg>
  );
}

function Dots({ n, className }: { n: 2 | 3 | 5 | 8 } & FaceProps) {
  const pos: Record<number, Array<[number, number, string]>> = {
    2: [
      [50, 38, "#2e7d32"],
      [50, 82, "#c62828"],
    ],
    3: [
      [30, 34, "#2e7d32"],
      [50, 60, "#c62828"],
      [70, 86, "#1565c0"],
    ],
    5: [
      [28, 32, "#2e7d32"],
      [72, 32, "#1565c0"],
      [50, 60, "#c62828"],
      [28, 88, "#1565c0"],
      [72, 88, "#2e7d32"],
    ],
    8: [
      [30, 30, "#2e7d32"],
      [70, 30, "#1565c0"],
      [30, 52, "#c62828"],
      [70, 52, "#2e7d32"],
      [30, 74, "#1565c0"],
      [70, 74, "#c62828"],
      [30, 96, "#2e7d32"],
      [70, 96, "#1565c0"],
    ],
  };
  return (
    <TileBase className={className}>
      {pos[n].map(([x, y, c], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="11" fill={c} opacity={0.92} />
          <circle cx={x} cy={y} r="6.5" fill="#fff" opacity={0.35} />
          <circle cx={x} cy={y} r="3" fill={c} opacity={0.7} />
        </g>
      ))}
    </TileBase>
  );
}

function Bamboo({ n, className }: { n: 2 | 3 | 5 | 8 } & FaceProps) {
  const sticks: Record<number, Array<[number, number, string]>> = {
    2: [
      [50, 40, "#2e7d32"],
      [50, 84, "#c62828"],
    ],
    3: [
      [50, 32, "#2e7d32"],
      [32, 82, "#2e7d32"],
      [68, 82, "#c62828"],
    ],
    5: [
      [30, 36, "#2e7d32"],
      [70, 36, "#c62828"],
      [50, 60, "#2e7d32"],
      [30, 88, "#c62828"],
      [70, 88, "#2e7d32"],
    ],
    8: [
      [28, 32, "#2e7d32"],
      [72, 32, "#2e7d32"],
      [28, 54, "#c62828"],
      [72, 54, "#2e7d32"],
      [28, 76, "#2e7d32"],
      [72, 76, "#c62828"],
      [28, 98, "#2e7d32"],
      [72, 98, "#2e7d32"],
    ],
  };
  return (
    <TileBase className={className}>
      {sticks[n].map(([x, y, c], i) => (
        <g key={i}>
          <rect x={x - 7} y={y - 16} width="14" height="32" rx="6" fill={c} opacity={0.92} />
          <rect x={x - 7} y={y - 3} width="14" height="6" fill="#fff" opacity={0.35} />
        </g>
      ))}
    </TileBase>
  );
}

const WAN_GLYPH: Record<number, string> = { 2: "二", 5: "五", 8: "八" };

function Wan({ n, className }: { n: 2 | 5 | 8 } & FaceProps) {
  return (
    <TileBase className={className}>
      <text
        x="50"
        y="52"
        textAnchor="middle"
        fontSize="40"
        fontWeight="800"
        fill="#1565c0"
        fontFamily="serif"
      >
        {WAN_GLYPH[n]}
      </text>
      <text
        x="50"
        y="102"
        textAnchor="middle"
        fontSize="42"
        fontWeight="800"
        fill="#c62828"
        fontFamily="serif"
      >
        萬
      </text>
    </TileBase>
  );
}

function Redz({ className }: FaceProps) {
  return (
    <TileBase className={className}>
      <text
        x="50"
        y="86"
        textAnchor="middle"
        fontSize="72"
        fontWeight="800"
        fill="#c62828"
        fontFamily="serif"
      >
        中
      </text>
    </TileBase>
  );
}

function Greenf({ className }: FaceProps) {
  return (
    <TileBase className={className}>
      <text
        x="50"
        y="86"
        textAnchor="middle"
        fontSize="72"
        fontWeight="800"
        fill="#2e7d32"
        fontFamily="serif"
      >
        發
      </text>
    </TileBase>
  );
}

function Ingot({ className }: FaceProps) {
  return (
    <TileBase gold className={className}>
      <rect
        x="18"
        y="20"
        width="64"
        height="80"
        rx="6"
        fill="none"
        stroke="#5c4bd8"
        strokeWidth="5"
      />
      <path
        d="M28 66 Q50 48 72 66 Q50 84 28 66 Z"
        fill="#f2b93b"
        stroke="#b98a2c"
        strokeWidth="2.5"
      />
      <ellipse cx="50" cy="62" rx="16" ry="7" fill="#ffe9a8" />
    </TileBase>
  );
}

function Jade({ className }: FaceProps) {
  return (
    <TileBase gold className={className}>
      <circle cx="50" cy="58" r="30" fill="#1b8a5a" stroke="#0d5c3a" strokeWidth="3" />
      <circle cx="50" cy="58" r="21" fill="none" stroke="#8fe6bd" strokeWidth="3" />
      <path
        d="M38 58 Q50 44 62 58 Q50 72 38 58 Z"
        fill="#8fe6bd"
      />
      <ellipse cx="50" cy="99" rx="16" ry="6" fill="#f2b93b" stroke="#b98a2c" strokeWidth="2" />
    </TileBase>
  );
}

function Scatter({ className }: FaceProps) {
  return (
    <TileBase gold className={className}>
      <circle cx="50" cy="58" r="32" fill="#c62828" stroke="#8e1c1c" strokeWidth="3" />
      <circle cx="50" cy="58" r="25" fill="none" stroke="#ffd76e" strokeWidth="2.5" />
      <text
        x="50"
        y="74"
        textAnchor="middle"
        fontSize="42"
        fontWeight="800"
        fill="#ffd76e"
        fontFamily="serif"
      >
        胡
      </text>
    </TileBase>
  );
}

function Wild({ className }: FaceProps) {
  return (
    <TileBase gold className={className}>
      <text
        x="50"
        y="58"
        textAnchor="middle"
        fontSize="30"
        fontWeight="900"
        fill="#8e5a12"
        fontFamily="Verdana, sans-serif"
        letterSpacing="1"
      >
        WILD
      </text>
      <path
        d="M28 88 Q50 70 72 88 Q50 106 28 88 Z"
        fill="#f2b93b"
        stroke="#b98a2c"
        strokeWidth="2.5"
      />
      <ellipse cx="50" cy="84" rx="15" ry="6" fill="#ffe9a8" />
    </TileBase>
  );
}

export function MahjongTile({
  symbol,
  className,
}: {
  symbol: MahjongSymbol | "";
  className?: string;
}) {
  switch (symbol) {
    case "dots2":
      return <Dots n={2} className={className} />;
    case "dots3":
      return <Dots n={3} className={className} />;
    case "dots5":
      return <Dots n={5} className={className} />;
    case "dots8":
      return <Dots n={8} className={className} />;
    case "bamboo2":
      return <Bamboo n={2} className={className} />;
    case "bamboo3":
      return <Bamboo n={3} className={className} />;
    case "bamboo5":
      return <Bamboo n={5} className={className} />;
    case "bamboo8":
      return <Bamboo n={8} className={className} />;
    case "wan2":
      return <Wan n={2} className={className} />;
    case "wan5":
      return <Wan n={5} className={className} />;
    case "wan8":
      return <Wan n={8} className={className} />;
    case "redz":
      return <Redz className={className} />;
    case "greenf":
      return <Greenf className={className} />;
    case "ingot":
      return <Ingot className={className} />;
    case "jade":
      return <Jade className={className} />;
    case "scatter":
      return <Scatter className={className} />;
    case "wild":
      return <Wild className={className} />;
    default:
      return <TileBase className={className} />;
  }
}

export const SYMBOL_LABEL: Record<MahjongSymbol, { th: string; en: string }> = {
  dots2: { th: "สองจุด", en: "2 Dots" },
  dots3: { th: "สามจุด", en: "3 Dots" },
  dots5: { th: "ห้าจุด", en: "5 Dots" },
  dots8: { th: "แปดจุด", en: "8 Dots" },
  bamboo2: { th: "ไม้ไผ่ 2", en: "2 Bamboo" },
  bamboo3: { th: "ไม้ไผ่ 3", en: "3 Bamboo" },
  bamboo5: { th: "ไม้ไผ่ 5", en: "5 Bamboo" },
  bamboo8: { th: "ไม้ไผ่ 8", en: "8 Bamboo" },
  wan2: { th: "สองหมื่น", en: "2 Wan" },
  wan5: { th: "ห้าหมื่น", en: "5 Wan" },
  wan8: { th: "แปดหมื่น", en: "8 Wan" },
  redz: { th: "แดงจง", en: "Red Zhong" },
  greenf: { th: "เขียวฟา", en: "Green Fa" },
  ingot: { th: "เงินตำลึงทอง", en: "Gold Ingot" },
  jade: { th: "หยกมังกร", en: "Dragon Jade" },
  scatter: { th: "Scatter 胡", en: "Scatter Hu" },
  wild: { th: "Wild", en: "Wild" },
};
