"use client";

import { Flag, Trophy } from "lucide-react";
import { PENALTY_SHOTS, PENALTY_ZONES, ZONE_LABEL, ZONE_SHORT, type PenaltyZone } from "@/lib/penalty";
import { cn } from "@/lib/utils";

/**
 * The penalty board.
 *
 * One SVG in one coordinate space (720×480) holds the camera view from behind the ball:
 * floodlit terrace, a goal with real depth and netting, a keeper with joints, and the
 * ball with a shadow that shrinks as it travels away. The six spots are drawn where the
 * keeper's gloves can actually reach them, so the picture always agrees with the result.
 *
 * Everything animates with CSS transitions on transforms — no element is re-mounted
 * between shots (the old board was re-keyed on every goal, which is what made a shot
 * stutter on a phone).
 */

type Ball = { x: number; y: number; scale: number; hidden: boolean };

export type PenaltyPitchProps = {
  th: boolean;
  phase: "idle" | "flying" | "result";
  keeper: PenaltyZone | null;
  ball: Ball;
  impact: { x: number; y: number; key: number } | null;
  lastShot: { zone: PenaltyZone; keeper: PenaltyZone; saved: boolean; multiplier: number } | null;
  active: boolean;
  canShoot: boolean;
  ladder: number[];
  goals: number;
  shots: number;
  shake: number;
  onShoot: (zone: PenaltyZone) => void;
};

/** Where the six spots sit inside the goal mouth, in SVG units. */
export const SPOT: Record<PenaltyZone, { x: number; y: number }> = {
  tl: { x: 196, y: 126 },
  tc: { x: 355, y: 116 },
  tr: { x: 514, y: 126 },
  bl: { x: 196, y: 208 },
  bc: { x: 355, y: 214 },
  br: { x: 514, y: 208 },
};

export const SPOT_LINE = 252; // the goal line
export const PENALTY_SPOT = { x: 355, y: 424 };

/** The keeper's dive, relative to his standing spot on the goal line. */
const DIVE: Record<PenaltyZone, { x: number; y: number; rot: number }> = {
  tl: { x: -128, y: -56, rot: -56 },
  // A centre dive is a jump, not a flight: any more lift puts his head over the crossbar
  // and out of the goal, which read as a glitch on the old board.
  tc: { x: 0, y: -42, rot: 0 },
  tr: { x: 128, y: -56, rot: 56 },
  bl: { x: -122, y: 26, rot: -44 },
  bc: { x: 0, y: 18, rot: 0 },
  br: { x: 122, y: 26, rot: 44 },
};

/**
 * Where the leading glove of a given dive actually ends up, in stage coordinates.
 * A saved shot parks the ball there instead of at the tap point — the tap point is inside
 * the goal, the glove is on the end of an arm, and putting the ball on the glove is what
 * makes "saved" read as a caught ball rather than a vanished one.
 */
export function keeperGlovePoint(zone: PenaltyZone) {
  const pose = DIVE[zone];
  const rad = (pose.rot * Math.PI) / 180;
  const side = zone === "tl" || zone === "bl" ? -1 : zone === "tr" || zone === "br" ? 1 : 0;
  const target = SPOT[zone];
  // Try both hands and keep whichever one the dive actually brings to the ball — with a
  // rotated rig the "near" hand is not always the one on the same side as the corner.
  const hands =
    side === 0
      ? [{ lx: 0, ly: -58 }]
      : [
          { lx: -99, ly: -38 },
          { lx: 99, ly: -38 },
        ];
  let best = { x: PENALTY_SPOT.x + pose.x, y: SPOT_LINE - 18 + pose.y, d: Number.POSITIVE_INFINITY };
  for (const h of hands) {
    const rx = h.lx * Math.cos(rad) - (h.ly + 18) * Math.sin(rad);
    const ry = h.lx * Math.sin(rad) + (h.ly + 18) * Math.cos(rad);
    const x = PENALTY_SPOT.x + pose.x + rx;
    const y = SPOT_LINE - 18 + pose.y + ry;
    const d = Math.hypot(x - target.x, y - target.y);
    if (d < best.d) best = { x, y, d };
  }
  return { x: best.x, y: best.y };
}

export function PenaltyPitch({
  th,
  phase,
  keeper,
  ball,
  impact,
  lastShot,
  active,
  canShoot,
  ladder,
  goals,
  shots,
  shake,
  onShoot,
}: PenaltyPitchProps) {
  const keeperPose = keeper ? DIVE[keeper] : null;
  const shotAt = phase === "flying" || phase === "result";

  return (
    <div className={cn("pk-board relative w-full", shake > 0 && "pk-shake")}>
      <svg viewBox="0 0 720 480" className="block h-auto w-full" role="img" aria-label={th ? "สนามยิงจุดโทษ" : "Penalty shootout"}>
        <defs>
          <linearGradient id="pkSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#04080f" />
            <stop offset="60%" stopColor="#07131c" />
            <stop offset="100%" stopColor="#0a1a1f" />
          </linearGradient>
          <linearGradient id="pkStand" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0a1720" />
            <stop offset="100%" stopColor="#060f15" />
          </linearGradient>
          <linearGradient id="pkGrass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2a8a52" />
            <stop offset="38%" stopColor="#1d6f41" />
            <stop offset="100%" stopColor="#0d4327" />
          </linearGradient>
          <linearGradient id="pkLamp" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#dff3ff" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#dff3ff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="pkPost" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="48%" stopColor="#e4edf3" />
            <stop offset="100%" stopColor="#9aa9b4" />
          </linearGradient>
          <linearGradient id="pkBar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="55%" stopColor="#dde8ef" />
            <stop offset="100%" stopColor="#9aa9b4" />
          </linearGradient>
          <linearGradient id="pkDepth" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0e2430" />
            <stop offset="55%" stopColor="#09161e" />
            <stop offset="100%" stopColor="#050c11" />
          </linearGradient>
          <linearGradient id="pkShirt" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#d8ff62" />
            <stop offset="100%" stopColor="#7fb911" />
          </linearGradient>
          <radialGradient id="pkBall" cx="33%" cy="26%" r="76%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="70%" stopColor="#e9eff4" />
            <stop offset="100%" stopColor="#9fafba" />
          </radialGradient>
          <radialGradient id="pkGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#d8ffe9" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#d8ffe9" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="pkVin" cx="50%" cy="42%" r="76%">
            <stop offset="54%" stopColor="#000000" stopOpacity="0" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.66" />
          </radialGradient>
          <clipPath id="pkNetClip">
            <rect x="116" y="72" width="478" height="180" />
          </clipPath>
          <clipPath id="pkBulgeClip">
            <circle cx={impact?.x ?? 355} cy={impact?.y ?? 160} r="52" />
          </clipPath>
          <g id="pkMesh">
            {Array.from({ length: 31 }, (_, i) => (
              <path key={`v${i}`} d={`M${116 + i * 16} 72 V252`} />
            ))}
            {Array.from({ length: 12 }, (_, i) => (
              <path key={`h${i}`} d={`M116 ${72 + i * 15} H594`} />
            ))}
          </g>
        </defs>

        {/* ---------------- night sky, terraces, floodlights ---------------- */}
        <rect width="720" height="480" fill="url(#pkSky)" />
        <rect y="66" width="720" height="86" fill="url(#pkStand)" />
        {/* terrace tiers, so the stand reads as steps rather than a black band */}
        <g fill="#0f2029" opacity="0.9">
          <rect y="70" width="720" height="7" />
          <rect y="84" width="720" height="7" />
          <rect y="98" width="720" height="7" />
          <rect y="112" width="720" height="7" />
          <rect y="126" width="720" height="7" />
        </g>
        <rect y="66" width="720" height="86" fill="url(#pkLamp)" opacity="0.5" />
        <rect y="146" width="720" height="6" fill="#0a161d" />
        <g opacity="0.7">
          {Array.from({ length: 52 }, (_, i) => (
            <circle
              key={`crowd-${i}`}
              cx={(i * 13.9) % 712}
              cy={76 + (i % 4) * 18}
              r={1.5 + (i % 3) * 0.45}
              fill={i % 8 === 0 ? "#ffd166" : i % 5 === 0 ? "#a3e0b8" : "#7fb0c6"}
              opacity={0.3 + (i % 5) * 0.12}
            />
          ))}
        </g>
        <rect y="150" width="720" height="3" fill="#12232c" />
        <g opacity="0.75">
          {[34, 686].map((tx) => (
            <g key={`tower-${tx}`}>
              <rect x={tx - 2.5} y="8" width="5" height="52" fill="#101f27" />
              <rect x={tx - 21} y="0" width="42" height="11" rx="2.5" fill="#14262f" />
              {[0, 1, 2].map((i) => (
                <circle key={i} cx={tx - 13 + i * 13} cy="5.5" r="2.8" fill="#eaf7ff" opacity="0.9" />
              ))}
              <path
                d={`M${tx - 34} 12 L${tx + 34} 12 L${tx + 132} 252 L${tx - 132} 252 Z`}
                fill="url(#pkLamp)"
                style={{ animation: "flood-breathe 6.5s ease-in-out infinite" }}
              />
            </g>
          ))}
        </g>

        {/* ---------------- the pitch ---------------- */}
        <path d="M0 150 H720 V480 H0 Z" fill="url(#pkGrass)" />
        {/* mown stripes: vertical bands widening toward the camera */}
        <g opacity="0.16" fill="#e9fff2">
          {[-2, -1, 0, 1, 2, 3].map((i) => {
            const farX = 360 + i * 96;
            const nearX = 360 + i * 188;
            return <path key={`stripe-${i}`} d={`M${farX - 46} 150 L${farX + 46} 150 L${nearX + 92} 480 L${nearX - 92} 480 Z`} />;
          })}
        </g>
        {/* goal area + penalty arc, in perspective */}
        <g fill="none" stroke="#eafdf1" strokeOpacity="0.3" strokeWidth="2.6">
          <path d="M104 252 H606" />
          <path d="M96 252 L60 316 H660 L624 252" strokeOpacity="0.22" />
          <path d="M168 252 L146 292 H564 L542 252" strokeOpacity="0.18" strokeWidth="2.2" />
        </g>
        <path d="M232 400 A150 52 0 0 0 478 400" fill="none" stroke="#eafdf1" strokeOpacity="0.16" strokeWidth="2.6" />
        <ellipse cx={PENALTY_SPOT.x} cy={PENALTY_SPOT.y} rx="8" ry="3.6" fill="#f4fff8" opacity="0.9" />

        {/* ---------------- the goal ---------------- */}
        <rect x="116" y="72" width="478" height="180" fill="url(#pkDepth)" />
        <g clipPath="url(#pkNetClip)" stroke="#d9ecf6" strokeWidth="0.9" fill="none" strokeOpacity={impact ? 0.4 : 0.24}>
          <use href="#pkMesh" />
        </g>
        {impact && (
          <>
            <g
              clipPath="url(#pkBulgeClip)"
              stroke="#ffffff"
              strokeWidth="1.2"
              strokeOpacity="0.85"
              fill="none"
              style={{ transformOrigin: `${impact.x}px ${impact.y}px`, animation: "net-bulge 720ms cubic-bezier(0.2,1.1,0.3,1) both" }}
            >
              <use href="#pkMesh" />
            </g>
            <circle cx={impact.x} cy={impact.y} r="30" fill="url(#pkGlow)" />
            {[0, 0.14].map((delay) => (
              <circle
                key={delay}
                cx={impact.x}
                cy={impact.y}
                r="40"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2.2"
                strokeOpacity="0.72"
                style={{ transformOrigin: `${impact.x}px ${impact.y}px`, animation: `net-ripple 760ms ease-out ${delay}s both` }}
              />
            ))}
          </>
        )}
        {/* side netting receding to the stanchions */}
        <g stroke="#cfe6f2" strokeOpacity="0.2" strokeWidth="1" fill="none">
          <path d="M116 72 L82 48 L82 240 L116 252" />
          <path d="M594 72 L628 48 L628 240 L594 252" />
          {[1, 2, 3].map((i) => (
            <path key={`sn-l-${i}`} d={`M${116 - i * 8.5} ${72 + i * 3} L${116 - i * 8.5} ${252}`} opacity={0.7} />
          ))}
          {[1, 2, 3].map((i) => (
            <path key={`sn-r-${i}`} d={`M${594 + i * 8.5} ${72 + i * 3} L${594 + i * 8.5} ${252}`} opacity={0.7} />
          ))}
        </g>
        {/* posts + crossbar */}
        <rect x="108" y="68" width="12" height="188" rx="4" fill="url(#pkPost)" />
        <rect x="590" y="68" width="12" height="188" rx="4" fill="url(#pkPost)" />
        <rect x="108" y="62" width="494" height="12" rx="5" fill="url(#pkBar)" />
        <ellipse cx="114" cy="252" rx="15" ry="4" fill="#000" opacity="0.34" />
        <ellipse cx="596" cy="252" rx="15" ry="4" fill="#000" opacity="0.34" />

        {/* ---------------- the six spots ---------------- */}
        {PENALTY_ZONES.map((zone) => {
          const p = SPOT[zone];
          const isKeeper = keeper === zone;
          // On a save the pink marker rides with the glove instead of sitting on the tap
          // spot: the ring and the caught ball then agree, and the goal mouth stays honest.
          const at =
            isKeeper && lastShot?.saved && lastShot.zone === zone ? keeperGlovePoint(zone) : p;
          const isShot = (phase === "flying" || phase === "result") && lastShot?.zone === zone;
          const lit = isKeeper || isShot;
          return (
            <g key={zone} opacity={lit || canShoot ? 1 : 0.62}>
              <circle cx={at.x} cy={at.y} r="31" fill={lit ? "#000" : "#04120d"} opacity="0.2" />
              <circle
                cx={at.x}
                cy={at.y}
                r="27"
                fill="none"
                stroke={isKeeper ? "#ff8fa3" : isShot ? "#c8ffdd" : "#8affc0"}
                strokeWidth={lit ? 2.6 : 1.3}
                strokeOpacity={lit ? 0.95 : 0.62}
                strokeDasharray={lit ? undefined : "5 7"}
              />
              <circle cx={at.x} cy={at.y} r="2.6" fill={isKeeper ? "#ff8fa3" : "#8affc0"} opacity={lit ? 0.95 : 0.55} />
            </g>
          );
        })}

        {/* ---------------- the keeper ---------------- */}
        <g transform={`translate(${PENALTY_SPOT.x} ${SPOT_LINE})`}>
          <ellipse cy="3" rx="40" ry="7" fill="#000" opacity="0.36" />
          <g
            style={{
              transform: keeperPose
                ? `translate(${keeperPose.x}px, ${keeperPose.y}px) rotate(${keeperPose.rot}deg)`
                : "translate(0px, 0px) rotate(0deg)",
              transformOrigin: "0px -18px",
              transition: "transform 300ms cubic-bezier(0.22, 0.9, 0.3, 1)",
            }}
          >
            <g style={{ animation: keeperPose ? undefined : "keeper-idle 3.4s ease-in-out infinite", transformOrigin: "0px 0px" }}>
              <g transform="scale(1.8)">
                {/* legs */}
                <path d="M-13 -4 L-19 30 L-6 32 L0 -2 Z" fill="#101e28" />
                <path d="M13 -4 L21 30 L8 32 L2 -2 Z" fill="#101e28" />
                <path d="M-20 30 L-6 32 L-8 38 L-24 36 Z" fill="#0a1610" />
                <path d="M21 30 L8 32 L6 38 L24 36 Z" fill="#0a1610" />
                {/* torso + shorts */}
                <path d="M-23 -12 Q-27 -34 -13 -46 L13 -46 Q27 -34 23 -12 Z" fill="url(#pkShirt)" />
                <path d="M-9 -44 Q0 -37 9 -44 L9 -22 Q0 -16 -9 -22 Z" fill="#0d1a11" opacity="0.16" />
                <path d="M-23 -13 L23 -13 L22 1 L2 1 L0 -6 L-2 1 L-22 1 Z" fill="#0f1c26" />
                <path d="M-22 1 H22" stroke="#0a141b" strokeWidth="1.4" />
                {/* arms */}
                <path d="M-21 -40 L-50 -24" stroke="url(#pkShirt)" strokeWidth="9.5" strokeLinecap="round" />
                <path d="M21 -40 L50 -24" stroke="url(#pkShirt)" strokeWidth="9.5" strokeLinecap="round" />
                <circle cx="-55" cy="-21" r="7.4" fill="#f4f9fc" />
                <circle cx="55" cy="-21" r="7.4" fill="#f4f9fc" />
                <path d="M-51 -27 a7.4 7.4 0 0 1 8 0" stroke="#c9d6de" strokeWidth="2" fill="none" />
                <path d="M51 -27 a7.4 7.4 0 0 0 -8 0" stroke="#c9d6de" strokeWidth="2" fill="none" />
                {/* socks */}
                <path d="M-19 26 L-6 28 L-7 34 L-21 32 Z" fill="#eef4f8" opacity="0.9" />
                <path d="M21 26 L8 28 L7 34 L21 32 Z" fill="#eef4f8" opacity="0.9" />
                {/* neck + head */}
                <rect x="-4.5" y="-52" width="9" height="9" fill="#d9a87c" />
                <circle cx="0" cy="-60" r="10.6" fill="#e8b98f" />
                <path d="M-10.6 -63 Q0 -75 10.6 -63 Q10.6 -71 0 -72.4 Q-10.6 -71 -10.6 -63" fill="#2a1c14" />
              </g>
            </g>
          </g>
        </g>

        {/* ---------------- the ball ---------------- */}
        {!ball.hidden && (
          <>
            <ellipse
              cx={ball.x}
              cy={ball.y + 22 * ball.scale}
              rx={16 * ball.scale}
              ry={4.6 * ball.scale}
              fill="#000"
              opacity={0.34 * ball.scale + 0.05}
              style={{ transition: "all 420ms cubic-bezier(0.22, 0.9, 0.3, 1)" }}
            />
            <g
              style={{
                transform: `translate(${ball.x}px, ${ball.y}px) scale(${ball.scale})`,
                transition: "transform 420ms cubic-bezier(0.22, 0.9, 0.3, 1)",
              }}
            >
              <g style={{ animation: phase === "flying" ? "ball-spin 520ms linear infinite" : undefined, transformOrigin: "0px 0px" }}>
                <circle r="17.5" fill="url(#pkBall)" stroke="#9aabb7" strokeWidth="0.8" />
                <path d="M0 -9.2 L7.9 -3 L4.9 7 L-4.9 7 L-7.9 -3 Z" fill="#16212b" />
                <path d="M-13.6 -3 L-7.9 -3 M13.6 -3 L7.9 -3 M-8.8 11.8 L-4.9 7 M8.8 11.8 L4.9 7 M0 -16 L0 -9.2" stroke="#16212b" strokeWidth="1.9" strokeLinecap="round" />
              </g>
            </g>
          </>
        )}

        {impact && <rect key={`flash-${impact.key}`} width="720" height="480" fill="#ffffff" style={{ animation: "goal-flash 560ms ease-out both" }} pointerEvents="none" />}
        <rect width="720" height="480" fill="url(#pkVin)" pointerEvents="none" />
      </svg>

      {/* tap targets on the six spots */}
      {active && (
        <div className="absolute inset-0">
          {PENALTY_ZONES.map((zone) => {
            const p = SPOT[zone];
            return (
              <button
                key={zone}
                type="button"
                onClick={() => onShoot(zone)}
                disabled={!canShoot}
                aria-label={th ? `ยิงไป${ZONE_LABEL[zone][0]}` : `Shoot ${ZONE_LABEL[zone][1]}`}
                className={cn(
                  "group absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition",
                  "h-[17%] w-[14%] min-h-11 min-w-11",
                  canShoot
                    ? "cursor-crosshair border-2 border-transparent hover:border-[#c8ffdd]/85 hover:bg-[#8affc0]/12 focus-visible:border-[#c8ffdd] focus-visible:outline-none"
                    : "pointer-events-none opacity-0",
                )}
                style={{ left: `${(p.x / 720) * 100}%`, top: `${((p.y + 6) / 480) * 100}%` }}
              >
                <span className="pointer-events-none absolute inset-x-0 -bottom-4 hidden justify-center text-[10px] font-bold uppercase tracking-wide text-[#d6ffe8]/0 transition group-hover:text-[#d6ffe8] sm:flex">
                  {th ? ZONE_SHORT[zone][0] : ZONE_SHORT[zone][1]}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* ladder + shots, along the bottom edge so the goal stays clear */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2 sm:p-2.5">
        <div className="rounded-lg border border-white/10 bg-black/55 px-2 py-1 backdrop-blur-sm">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
            <Trophy className="h-2.5 w-2.5 text-gold" /> {th ? "ตัวคูณ" : "Ladder"}
          </div>
          <div className="mt-0.5 flex items-center gap-1">
            {ladder.map((m, i) => (
              <span
                key={i}
                className={cn(
                  "rounded px-1 py-0.5 font-mono text-[10px] font-bold transition",
                  i < goals ? "bg-[#8affc0]/20 text-[#b6ffd6]" : "bg-white/[0.06] text-white/40",
                )}
              >
                ×{Number(m).toFixed(2)}
              </span>
            ))}
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-black/55 px-2 py-1 text-right backdrop-blur-sm">
          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">{th ? "ยิงแล้ว" : "Shots"}</div>
          <div className="font-mono text-xs font-black text-white">
            {shots}/{PENALTY_SHOTS}
          </div>
        </div>
      </div>

      {/* what just happened, in words */}
      {lastShot && !shotAt && (
        <div className="pointer-events-none absolute inset-x-0 bottom-14 flex justify-center px-3">
          <div
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold backdrop-blur-sm",
              lastShot.saved ? "border-rose-400/40 bg-rose-950/60 text-rose-100" : "border-[#8affc0]/40 bg-[#052a1b]/70 text-[#c8ffdd]",
            )}
          >
            <Flag className="h-3 w-3" />
            {th ? "ยิง" : "Shot"} {ZONE_LABEL[lastShot.zone][th ? 0 : 1]} · {th ? "โกล์" : "Keeper"} {ZONE_LABEL[lastShot.keeper][th ? 0 : 1]}
            {lastShot.saved ? (th ? " · เซฟ" : " · saved") : ` · ×${lastShot.multiplier.toFixed(2)}`}
          </div>
        </div>
      )}
    </div>
  );
}
