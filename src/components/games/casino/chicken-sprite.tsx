"use client";

import { cn } from "@/lib/utils";

/**
 * The chicken, drawn rather than photographed.
 *
 * Earlier rounds pasted a PNG inside a gold coin — a bird in a circle, sitting still.
 * This is an actual little character: body, wing, tail, comb, beak, two legs with feet,
 * and it behaves — it bobs while it stands, its legs alternate while it walks, it pecks
 * at the road when it has been standing a while, and when a car gets it, it tumbles over
 * with X eyes while feathers come off. All pure SVG so it stays crisp at 40px and needs
 * no asset, and every pose is driven by the keyframes in globals.css.
 */

export type ChickenPose = "idle" | "walk" | "dead";

export function ChickenSprite({
  pose = "idle",
  className,
  title,
}: {
  pose?: ChickenPose;
  className?: string;
  title?: string;
}) {
  const dead = pose === "dead";
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn("block overflow-visible", className)}
      role={title ? "img" : "presentation"}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <linearGradient id="chkBody" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#f3ead7" />
          <stop offset="100%" stopColor="#cdbfa4" />
        </linearGradient>
        <linearGradient id="chkWingG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e9dec5" />
          <stop offset="100%" stopColor="#c3b394" />
        </linearGradient>
        <linearGradient id="chkComb" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ff6b5e" />
          <stop offset="100%" stopColor="#c62b25" />
        </linearGradient>
        <linearGradient id="chkBeak" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffc861" />
          <stop offset="100%" stopColor="#e08a1c" />
        </linearGradient>
      </defs>

      {/* ground shadow */}
      <ellipse cx="31" cy="57.5" rx="14" ry="3.1" fill="#000" opacity={dead ? 0.28 : 0.42} />

      {/* legs — the walk pose alternates them, the dead pose folds them in */}
      {dead ? (
        <g stroke="#c9761b" strokeWidth="2.4" strokeLinecap="round">
          <path d="M26 46 L30 51" />
          <path d="M35 46 L33 51" />
        </g>
      ) : (
        <>
          <g className={pose === "walk" ? "chk-leg-a" : undefined} style={{ transformOrigin: "28px 45px" }}>
            <path d="M28 44 L26.5 54" stroke="#c9761b" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M26.5 54 L22.5 56 M26.5 54 L26.8 56.6 M26.5 54 L30.5 56" stroke="#c9761b" strokeWidth="2" strokeLinecap="round" />
          </g>
          <g className={pose === "walk" ? "chk-leg-b" : undefined} style={{ transformOrigin: "34px 45px" }}>
            <path d="M34 44 L35.5 54" stroke="#c9761b" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M35.5 54 L31.5 56 M35.5 54 L35.8 56.6 M35.5 54 L39.5 56" stroke="#c9761b" strokeWidth="2" strokeLinecap="round" />
          </g>
        </>
      )}

      <g className={cn(pose === "walk" && "chk-waddle")} style={{ transformOrigin: "30px 40px" }}>
        {/* tail feathers */}
        <g fill="url(#chkWingG)" stroke="#b3a184" strokeWidth="0.7">
          <path d="M15 30 Q6 22 9 32 Q4 30 10 36 Z" />
          <path d="M16 34 Q7 31 11 39 Q6 38 13 41 Z" opacity="0.9" />
        </g>

        {/* body */}
        <ellipse cx="28" cy="38" rx="16.5" ry="12.5" fill="url(#chkBody)" stroke="#b8a888" strokeWidth="0.9" />
        {/* breast highlight */}
        <ellipse cx="34" cy="40" rx="8" ry="8.5" fill="#ffffff" opacity="0.55" />

        {/* wing */}
        <path
          d="M22 33 Q31 29 35 35 Q33 42 24 42 Q19 39 22 33 Z"
          fill="url(#chkWingG)"
          stroke="#b09d7d"
          strokeWidth="0.8"
          className={dead ? undefined : "chk-wing"}
          style={{ transformOrigin: "28px 36px" }}
        />
        <path d="M24 36 Q29 35 32 38" stroke="#b09d7d" strokeWidth="0.8" fill="none" opacity="0.8" />

        {/* head */}
        <g className={cn(!dead && "chk-head")} style={{ transformOrigin: "41px 30px" }}>
          {/* neck */}
          <path d="M34 30 Q36 20 44 19 L47 30 Q42 34 34 34 Z" fill="url(#chkBody)" stroke="#b8a888" strokeWidth="0.8" />
          <circle cx="44" cy="23" r="9.6" fill="url(#chkBody)" stroke="#b8a888" strokeWidth="0.9" />

          {/* comb */}
          <path
            d="M37.5 15.5 Q37.8 10.5 40.4 13.6 Q41.6 8.2 44 12.6 Q45.6 7.6 47.6 12.4 Q50.2 9 50.6 15.2 Z"
            fill="url(#chkComb)"
            stroke="#9c1d18"
            strokeWidth="0.7"
          />
          {/* wattle */}
          <ellipse cx="48.6" cy="30.6" rx="2.6" ry="3.4" fill="#e0392f" stroke="#9c1d18" strokeWidth="0.6" />
          {/* beak */}
          <path d="M52.5 21.5 L60.5 23.6 L52.5 26.4 Z" fill="url(#chkBeak)" stroke="#b9700f" strokeWidth="0.7" />
          <path d="M52.6 24.4 L59 24.2" stroke="#a8640c" strokeWidth="0.7" />
          {/* cheek */}
          <ellipse cx="43.4" cy="27.6" rx="3.2" ry="1.9" fill="#ff8f7d" opacity="0.28" />
          {/* eye */}
          {dead ? (
            <g stroke="#141a20" strokeWidth="1.7" strokeLinecap="round">
              <path d="M42.6 19.4 L47.2 23.6" />
              <path d="M47.2 19.4 L42.6 23.6" />
            </g>
          ) : (
            <>
              <circle cx="45" cy="21.4" r="2.3" fill="#141a20" />
              <circle cx="45.8" cy="20.6" r="0.85" fill="#ffffff" />
            </>
          )}
        </g>
      </g>

      {dead && (
        <>
          {/* feathers off the body */}
          <g fill="#f6efdf" stroke="#c8b99c" strokeWidth="0.6">
            <path className="chk-feather chk-feather-1" d="M40 30 q4 -4 7 -2 q-3 4 -7 2" />
            <path className="chk-feather chk-feather-2" d="M18 26 q-4 -5 -8 -3 q4 5 8 3" />
            <path className="chk-feather chk-feather-3" d="M30 20 q2 -6 6 -6 q-1 6 -6 6" />
            <path className="chk-feather chk-feather-4" d="M12 40 q-6 0 -7 4 q6 1 7 -4" />
          </g>
          {/* impact star */}
          <path className="chk-impact" d="M52 34 l3.4 -6 l1.2 6.4 l6 -2.4 l-3.6 5.6 l6 2.2 l-6.2 1.6" fill="none" stroke="#ffd166" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/** The end of the road: golden-brown, upside down, steaming. Still a chicken, still drawn. */
export function RoastChicken({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("block overflow-visible", className)} aria-hidden>
      <defs>
        <radialGradient id="chkRoast" cx="38%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#f0b56a" />
          <stop offset="55%" stopColor="#d08a3c" />
          <stop offset="100%" stopColor="#9a5418" />
        </radialGradient>
      </defs>
      <ellipse cx="32" cy="52" rx="16" ry="3" fill="#000" opacity="0.4" />
      {/* steam */}
      <g stroke="#ffffff" strokeOpacity="0.4" strokeWidth="1.6" strokeLinecap="round" fill="none">
        <path className="chk-steam chk-steam-1" d="M26 20 q3 -4 0 -8 q-3 -4 0 -7" />
        <path className="chk-steam chk-steam-2" d="M34 18 q3 -4 0 -8 q-3 -4 0 -7" />
        <path className="chk-steam chk-steam-3" d="M42 21 q3 -4 0 -7" />
      </g>
      {/* trussed body */}
      <ellipse cx="31" cy="40" rx="17" ry="11.5" fill="url(#chkRoast)" stroke="#7d3f10" strokeWidth="1" />
      <ellipse cx="36" cy="43" rx="8" ry="6" fill="#f3c98c" opacity="0.35" />
      {/* drumsticks up */}
      <path d="M20 32 q-3 -9 3 -11 q4 2 2 11 Z" fill="url(#chkRoast)" stroke="#7d3f10" strokeWidth="0.9" />
      <path d="M42 32 q3 -9 -3 -11 q-4 2 -2 11 Z" fill="url(#chkRoast)" stroke="#7d3f10" strokeWidth="0.9" />
      {/* string */}
      <path d="M16 40 H46 M31 29 V51" stroke="#e8e2d2" strokeWidth="1.1" opacity="0.75" />
      {/* X eyes on the little head */}
      <circle cx="44" cy="34" r="6" fill="url(#chkRoast)" stroke="#7d3f10" strokeWidth="0.8" />
      <g stroke="#2a1508" strokeWidth="1.4" strokeLinecap="round">
        <path d="M42 32.5 L45.6 36" />
        <path d="M45.6 32.5 L42 36" />
      </g>
    </svg>
  );
}

/** A car, seen from above, driving down the lane that was never safe.
 *  Drawn along the direction of the road (nose to the right) so it reads as traffic
 *  rather than a sticker: body, roof, both windows, wheels tucked under the arches,
 *  headlights throwing a cone, tail-lights, and a shadow that sits it on the tarmac. */
export function RoadCar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 48" className={cn("block overflow-visible", className)} aria-hidden>
      <defs>
        <linearGradient id="chkCarBody" x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor="#f06a5e" />
          <stop offset="38%" stopColor="#c34036" />
          <stop offset="100%" stopColor="#7b1d19" />
        </linearGradient>
        <linearGradient id="chkCarGlass" x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor="#dff3ff" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#8fb8cc" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#31485a" stopOpacity="0.95" />
        </linearGradient>
        <radialGradient id="chkCarLight" cx="0.1" cy="0.5" r="0.9">
          <stop offset="0%" stopColor="#ffe9a3" stopOpacity="0.55" />
          <stop offset="60%" stopColor="#ffe9a3" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#ffe9a3" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* headlight cone, spilling out ahead of the nose */}
      <path d="M88 14 L96 6 L96 42 L88 34 Z" fill="url(#chkCarLight)" />
      {/* contact shadow */}
      <ellipse cx="47" cy="27" rx="40" ry="14" fill="#000" opacity="0.45" />
      {/* wheels, mostly hidden under the arches */}
      <g fill="#0b1014">
        <rect x="20" y="4" width="16" height="7" rx="3" />
        <rect x="20" y="37" width="16" height="7" rx="3" />
        <rect x="62" y="4" width="15" height="7" rx="3" />
        <rect x="62" y="37" width="15" height="7" rx="3" />
      </g>
      {/* body shell */}
      <path
        d="M10 14 Q10 8 18 8 H70 Q82 8 87 16 L89 24 L89 26 Q87 34 78 34 H18 Q10 34 10 28 Z"
        fill="url(#chkCarBody)"
        stroke="#5a1410"
        strokeWidth="1"
      />
      {/* bonnet seam + roof */}
      <path d="M12 21 H84" stroke="#6d1712" strokeWidth="0.7" opacity="0.5" />
      <rect x="36" y="9" width="30" height="26" rx="5" fill="#000" opacity="0.16" />
      {/* windscreen and rear window */}
      <path d="M62 10 H70 Q79 10 82 17 L83 20 H62 Z" fill="url(#chkCarGlass)" stroke="#26333d" strokeWidth="0.8" />
      <path d="M20 10 H34 L34 20 H17 L18 14 Q19 10 20 10 Z" fill="url(#chkCarGlass)" opacity="0.7" stroke="#26333d" strokeWidth="0.8" />
      {/* roof glint */}
      <path d="M38 11 H64 L62 15 H40 Z" fill="#fff" opacity="0.14" />
      {/* roof rails / mirror stalks */}
      <rect x="65" y="6" width="6" height="2.6" rx="1.3" fill="#e7ded2" opacity="0.75" />
      <rect x="65" y="35" width="6" height="2.6" rx="1.3" fill="#e7ded2" opacity="0.75" />
      {/* headlights */}
      <rect x="83" y="12" width="4.5" height="5" rx="2" fill="#fff4c8" />
      <rect x="83" y="26" width="4.5" height="5" rx="2" fill="#fff4c8" />
      {/* tail-lights */}
      <rect x="10" y="12.5" width="3" height="4.5" rx="1.4" fill="#ff5a4a" opacity="0.9" />
      <rect x="10" y="27" width="3" height="4.5" rx="1.4" fill="#ff5a4a" opacity="0.9" />
      {/* specular sweep along the flank */}
      <path d="M22 19 Q48 16 78 19" stroke="#fff" strokeOpacity="0.22" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** A chalk-outline nest for the start cell, so the chicken has somewhere to stand. */
export function NestPad({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("block", className)} aria-hidden>
      <ellipse cx="32" cy="46" rx="20" ry="7.5" fill="#3a2a12" />
      <g stroke="#a9793a" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.85">
        <path d="M14 46 q8 -5 18 -5 q10 0 18 5" />
        <path d="M17 49 q7 -4 15 -4 q8 0 15 4" />
        <path d="M20 51 q6 -3 12 -3 q6 0 12 3" />
      </g>
      <g stroke="#d9b26a" strokeWidth="1.2" strokeLinecap="round" opacity="0.6">
        <path d="M18 44 l6 -2" />
        <path d="M40 43 l6 2" />
      </g>
    </svg>
  );
}

/** Checkered flag at the end of the twenty steps. */
export function FinishFlag({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 64" className={cn("block", className)} aria-hidden>
      <rect x="9" y="6" width="3" height="52" rx="1.5" fill="#c9d6de" />
      <g>
        {Array.from({ length: 4 }, (_, r) =>
          Array.from({ length: 4 }, (_, c) => (
            <rect
              key={`${r}-${c}`}
              x={12 + c * 6}
              y={8 + r * 6}
              width="6"
              height="6"
              fill={(r + c) % 2 === 0 ? "#f2f7fa" : "#141b21"}
            />
          )),
        )}
      </g>
      <path d="M12 32 L36 32 M12 8 L12 32" stroke="#8b98a2" strokeWidth="0.8" fill="none" />
    </svg>
  );
}
