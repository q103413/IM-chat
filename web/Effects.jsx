import React, { useEffect, useRef } from "react";
import { PartyPopper, Heart, Star, RotateCcw } from "lucide-react";
export const presets = [
  ["fireworks", "绽放烟花", PartyPopper],
  ["hearts", "心动时刻", Heart],
  ["stars", "许愿流星", Star],
];
export function EffectCard({ message }) {
  const [id, name, Symbol] =
    presets.find(([, s]) => s === message.body) || presets[0];
  return (
    <button
      className={"effect-card fx-" + id}
      onClick={() =>
        window.dispatchEvent(
          new CustomEvent("lumen:effect", {
            detail: { ...message, replay: true },
          }),
        )
      }
    >
      <Symbol size={29} />
      <span>
        {name}
        <small>
          <RotateCcw size={12} />
          点击重播
        </small>
      </span>
    </button>
  );
}
const rand = (a, b) => a + Math.random() * (b - a);
const tau = Math.PI * 2;
const heart = new Path2D(
  "M0 1 C-1.9 -.3 -0.6 -1.6 0 -.72 C.6 -1.6 1.9 -.3 0 1",
);
const star = new Path2D(
  "M0 -1 Q.12 -.12 1 0 Q.12 .12 0 1 Q-.12 .12 -1 0 Q-.12 -.12 0 -1",
);
function animate(canvas, kind) {
  const w = innerWidth,
    h = innerHeight,
    dpr = Math.min(devicePixelRatio, 2),
    ctx = canvas.getContext("2d");
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);
  const fireworks = kind === "fireworks",
    hearts = kind === "hearts";
  const colors = hearts
    ? ["#ff6588", "#ff90dc", "#ff507d", "#ffa3ac"]
    : ["#53e4ff", "#ff7de3", "#ffc762", "#a789ff", "#75ffc7"];
  const particles = [];
  for (let i = 0; i < (fireworks ? 6 : 1); i++) {
    const cx = w * rand(0.14, 0.86),
      cy = h * rand(0.17, 0.62),
      delay = 0.22 + i * 0.34;
    const color = colors[i % colors.length];
    for (let j = 0; j < (fireworks ? 85 : hearts ? 80 : 48); j++) {
      const a = rand(0, tau),
        speed = rand(0.3, 1) * Math.min(330, w * 0.52);
      particles.push({
        x: fireworks ? cx : w * rand(0, hearts ? 1 : 1.65),
        y: fireworks ? cy : hearts ? h + 35 : -40,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        delay: fireworks ? delay : rand(0, 1.65),
        life: fireworks
          ? rand(0.72, 1.35)
          : hearts
            ? rand(1.4, 2.6)
            : rand(0.75, 1.4),
        size: fireworks ? rand(1, 3) : hearts ? rand(5, 24) : rand(3, 11),
        a,
        color: fireworks ? (j % 5 ? color : "#fff") : colors[j % colors.length],
      });
    }
  }
  const start = performance.now();
  let frame;
  function draw(now) {
    const elapsed = (now - start) / 1000;
    ctx.clearRect(0, 0, w, h);
    let alive = false;
    for (const p of particles) {
      const t = elapsed - p.delay,
        k = t / p.life;
      if (k > 1) continue;
      alive = true;
      if (t < 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(1, 5 * (1 - k), k * 18);
      ctx.fillStyle = p.color;
      if (hearts) {
        ctx.translate(p.x + Math.sin(p.a + 6 * k) * 42, p.y - (h + 75) * k);
        ctx.rotate(Math.sin(p.a + k * 7) * 0.45);
        ctx.scale(p.size, p.size);
        ctx.fill(heart);
      } else {
        const d = 1.2 * (1 - Math.exp(-2 * t));
        const x = fireworks ? p.x + p.vx * d : p.x - h * k * 0.8,
          y = fireworks ? p.y + p.vy * d + 100 * t * t : p.y + (h + 90) * k;
        const tx = fireworks ? x - p.vx * 0.09 * (1 - k) : x + 105,
          ty = fireworks ? y - p.vy * 0.09 * (1 - k) - t * 14 : y - 131;
        const streak = ctx.createLinearGradient(tx, ty, x, y);
        streak.addColorStop(0, "transparent");
        streak.addColorStop(1, p.color);
        ctx.strokeStyle = streak;
        ctx.lineWidth = p.size * 0.85;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.translate(x, y);
        ctx.scale(p.size * 1.5, p.size * 1.5);
        ctx.fillStyle = "white";
        ctx.fill(star);
      }
      ctx.restore();
    }
    if (alive) frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    ctx.clearRect(0, 0, w, h);
  };
}
export function EffectLayer({ enabled, room }) {
  const canvas = useRef();
  useEffect(() => {
    const seen = new Set();
    let stop;
    const play = ({ detail: m }) => {
      if (
        m.room !== room ||
        document.hidden ||
        !document.querySelector("article")?.offsetWidth
      )
        return;
      if (
        !m.replay &&
        (!enabled || seen.has(m.id) || document.querySelector(".veil,.monitor"))
      )
        return;
      seen.add(m.id);
      if (seen.size > 64) seen.delete(seen.values().next().value);
      const preset = presets.find(([, s]) => s === m.body);
      if (!preset) return;
      stop?.();
      stop = animate(canvas.current, preset[0]);
    };
    window.addEventListener("lumen:effect", play);
    return () => {
      stop?.();
      window.removeEventListener("lumen:effect", play);
    };
  }, [enabled, room]);
  return <canvas className="fx-canvas" ref={canvas} aria-hidden="true" />;
}
