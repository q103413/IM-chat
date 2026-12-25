import React, { memo } from "react";

// Keep scenery stable across message updates and window resizes.
function random(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}
function ridge(points, noise, r) {
  const path = [];
  function segment([x, y], [u, v], n) {
    if (u - x < 3) {
      path.push([x, y]);
      return;
    }
    const m = [(x + u) / 2, (y + v) / 2 + (r() - 0.5) * n];
    segment([x, y], m, n * 0.57);
    segment(m, [u, v], n * 0.57);
  }
  points.slice(1).forEach((p, i) => segment(points[i], p, noise));
  return (
    "M" +
    [...path, points.at(-1)]
      .map(([x, y]) => Math.round(x) + " " + Math.round(y))
      .join("L")
  );
}
function scenery() {
  const r = random(173);
  const far = ridge(
    [
      [0, 230],
      [150, 282],
      [264, 234],
      [395, 289],
      [512, 201],
      [540, 220],
      [578, 195],
      [662, 109],
      [716, 160],
      [744, 148],
      [832, 230],
      [920, 187],
      [1000, 230],
    ],
    42,
    r,
  );
  const near = ridge(
    [
      [0, 130],
      [113, 206],
      [171, 223],
      [240, 292],
      [408, 350],
      [576, 366],
      [750, 335],
      [848, 263],
      [927, 235],
      [1000, 166],
    ],
    31,
    r,
  );
  const bank = ridge(
    [
      [0, 271],
      [119, 317],
      [175, 350],
      [358, 381],
      [566, 394],
      [756, 352],
      [906, 315],
      [1000, 262],
    ],
    20,
    r,
  );
  return (
    <svg className="ranges" viewBox="0 0 1000 550" preserveAspectRatio="none">
      <defs>
        <linearGradient id="depth" x2="0" y2="1">
          <stop stopColor="var(--peak)" />
          <stop offset="1" stopColor="var(--haze)" />
        </linearGradient>
        <linearGradient id="water" x2="0" y2="1">
          <stop stopColor="var(--haze)" />
          <stop offset="1" stopColor="var(--pine)" />
        </linearGradient>
        <path
          id="fir"
          d="M0 0l-4 14 2-1-5 11 3-2-6 14 6-3-9 17 11-3v8h4v-8l11 3-9-17 6 3-6-14 3 2-5-11 2 1Z"
        />
      </defs>
      <path d={far + "V405H0Z"} fill="url(#depth)" />
      <path
        d="M578 195 662 109 638 158 641 166 602 212 620 175ZM662 109 716 160 692 146 710 183 678 150ZM714 168 744 148 757 168 745 159 720 187Z"
        fill="var(--ice)"
        opacity=".51"
      />
      <path d={near + "V399H0Z"} fill="var(--hill)" />
      <path d={bank + "V410H0Z"} fill="var(--pine)" />
      <rect y="397" width="1000" height="280" fill="url(#water)" />
      {Array.from({ length: 90 }, (_, i) => (
        <rect
          key={i}
          x={r() * 1000}
          y={400 + r() * 143}
          width={r() * 65 + 4}
          height={r() * 1.8}
          rx="1"
          fill="var(--ice)"
          opacity={r() * 0.33}
        />
      ))}
      {[false, true].map((m) => (
        <g
          key={String(m)}
          transform={m ? "translate(1000 0) scale(-1 1)" : undefined}
          fill="var(--shore)"
        >
          <path d="M0 335Q94 385 305 430L0 444ZM0 449L410 500 560 550V700H0Z" />
          {Array.from({ length: 150 }, (_, i) => {
            const x = r() * 245,
              h = (1 - x / 255) * (r() * 2 + 0.1);
            return (
              <use
                key={i}
                href="#fir"
                transform={
                  "translate(" +
                  x +
                  " " +
                  (340 + x * 0.39 - 51 * h) +
                  ") scale(" +
                  h * 0.65 +
                  " " +
                  h +
                  ")"
                }
              />
            );
          })}
          {Array.from({ length: 35 }, (_, i) => {
            const x = r() * 190,
              h = (1 - x / 210) * (r() * 4 + 0.9);
            return (
              <use
                key={i}
                href="#fir"
                transform={
                  "translate(" +
                  x +
                  " " +
                  (485 - 53 * h) +
                  ") scale(" +
                  h * 0.74 +
                  " " +
                  h +
                  ")"
                }
              />
            );
          })}
        </g>
      ))}
    </svg>
  );
}
export const Landscape = memo(function Landscape() {
  const rand = random(71);
  return (
    <div className="sky" aria-hidden="true">
      <div className="veil-light" />
      <div className="veil-light second" />
      <div className="stars">
        {Array.from({ length: 96 }, (_, i) => (
          <i
            key={i}
            style={{
              left: rand() * 100 + "%",
              top: rand() * 100 + "%",
              animationDelay: -rand() * 5 + "s",
              opacity: rand() * 0.75 + 0.24,
            }}
          />
        ))}
      </div>
      <div className="orbit" />
      <div className="shoot" />
      <div className="shoot tail" />
      {scenery()}
    </div>
  );
});

export function burst(target, emoji) {
  if (!target || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const b = target.getBoundingClientRect?.() || target;
  for (let i = 0; i < 16; i++) {
    const p = document.createElement("span");
    p.className = "spark";
    const color = ["#75faff", "#ffcd84", "#9e87ff", "#ff84c3", "#fff"][i % 5];
    const face = emoji && i % 4 === 0;
    p.textContent = face ? emoji : "";
    Object.assign(p.style, {
      left: b.left + b.width / 2 + "px",
      top: b.top + b.height / 2 + "px",
      background: face ? "" : color,
      boxShadow: face ? "" : "0 0 8px " + color,
    });
    document.body.append(p);
    const dx = Math.random() * 156 - 78,
      dy = -(Math.random() * 88 + 35);
    const move = (x, y, s) =>
      "translate(" + x + "px," + y + "px) scale(" + s + ")";
    const a = p.animate(
      [
        { opacity: 0, transform: move(0, 0, 0.1) },
        {
          opacity: 1,
          transform: move(dx * 0.58, dy * 0.77, 1.2),
          offset: 0.32,
        },
        { opacity: 0, transform: move(dx, dy, 0.45) },
      ],
      { duration: 650 + Math.random() * 330, easing: "ease-out" },
    );
    a.onfinish = a.oncancel = () => p.remove();
  }
}
