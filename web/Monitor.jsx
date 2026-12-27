import React, { useEffect, useState } from "react";
import {
  Activity,
  Radio,
  UsersRound,
  Video,
  MessageCircle,
  Database,
  Server,
  Maximize,
  Minimize,
  X,
  Orbit,
  Cpu,
} from "lucide-react";
import { api } from "./api";
const sum = (list, key) => list.reduce((a, b) => a + b[key], 0);
const clock = (t) =>
  new Date(t * 1000).toLocaleTimeString("zh-CN", { hour12: false });
const ms = (n) => (n < 0 ? "不可用" : n.toFixed(2) + " ms");
function Graph({ data, now }) {
  const [focus, setFocus] = useState(null);
  const max = [0, 1].map((i) => Math.max(1, ...data.map((a) => a[i])));
  const scale = (i) => (
    <div className={i ? "push-scale" : "sent-scale"}>
      {[1, 0.75, 0.5, 0.25, 0].map((n) => (
        <small key={n}>{+(max[i] * n).toFixed(2)}</small>
      ))}
    </div>
  );
  const series = (i) =>
    data
      .map((a, j) =>
        [(j * 760) / (data.length - 1), 176 - (170 * a[i]) / max[i]].join(","),
      )
      .join(" ");
  return (
    <div className="plot">
      {scale(0)}
      <svg
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setFocus(
            Math.round(
              ((e.clientX - rect.left) / rect.width) * (data.length - 1),
            ),
          );
        }}
        onPointerLeave={() => setFocus(null)}
        viewBox="0 0 760 184"
        preserveAspectRatio="none"
        role="img"
        aria-label="写入与推送速率"
      >
        {[6, 48.5, 91, 133.5, 176].map((y) => (
          <path
            key={y}
            d={"M0 " + y + "h760"}
            stroke="#758fc638"
            strokeDasharray="3 5"
          />
        ))}
        {["#9e8bff", "#28e4c9"].map((color, i) => (
          <g key={color}>
            <defs>
              <linearGradient id={"graph" + i} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor={color} stopOpacity=".32" />
                <stop offset="1" stopColor={color} stopOpacity=".01" />
              </linearGradient>
            </defs>
            <polygon
              points={"0,176 " + series(i) + " 760,176"}
              fill={"url(#graph" + i + ")"}
            />
            <polyline
              fill="none"
              stroke={color}
              strokeWidth="2.2"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              points={series(i)}
            />
          </g>
        ))}
        {data[focus] && (
          <path
            d={"M" + (focus * 760) / (data.length - 1) + " 0v184"}
            stroke="#fff9"
            strokeDasharray="4 3"
          />
        )}
      </svg>
      {scale(1)}
      {data[focus] && (
        <output style={{ [focus > data.length / 2 ? "left" : "right"]: "15%" }}>
          {clock(now - 2 * (data.length - 1 - focus))}
          <br />
          写入 {data[focus][0]} 条/秒
          <br />
          推送 {data[focus][1]} 帧/秒
        </output>
      )}
    </div>
  );
}
function Gauge({ name, v }) {
  return (
    <div className="gauge">
      <div>
        {name}
        <b>{v < 0 ? "无数据" : v.toFixed(1) + "%"}</b>
      </div>
      <i>
        <span style={{ width: Math.max(0, v) + "%" }} />
      </i>
    </div>
  );
}
export default function Monitor({ onClose }) {
  const [data, update] = useState(null),
    [error, fail] = useState(""),
    [period, range] = useState(60),
    [full, fullscreen] = useState(false);
  useEffect(() => {
    let live = true,
      t;
    async function poll() {
      try {
        const d = await api("metrics");
        if (live) {
          update(d);
          fail("");
        }
      } catch (e) {
        if (live) fail(e.message);
      } finally {
        if (live) t = setTimeout(poll, 2000);
      }
    }
    poll();
    function sync() {
      fullscreen(!!document.fullscreenElement);
    }
    document.addEventListener("fullscreenchange", sync);
    return () => {
      live = false;
      clearTimeout(t);
      document.removeEventListener("fullscreenchange", sync);
    };
  }, []);
  const { samples = [], now = 0 } = data || {};
  const nodes = Object.values(
    Object.fromEntries(samples.map((s) => [s.node, s])),
  ).sort((a, b) => a.node.localeCompare(b.node));
  const live = nodes.filter((n) => now - n.at < 7);
  const rates = Array.from({ length: period / 2 }, () => [0, 0]);
  for (const s of samples) {
    const i = rates.length - 1 - Math.floor((now - s.at) / 2);
    if (rates[i]) {
      rates[i][0] += s.sent / 2;
      rates[i][1] += s.push / 2;
    }
  }
  const windowed = samples.filter((s) => s.at > now - period);
  const model = live.find((n) => n.model)?.model;
  const ok =
    !error &&
    live.length &&
    live.length === nodes.length &&
    live.every((n) => n.db >= 0 && n.cache >= 0);
  return (
    <div className="monitor" role="dialog" aria-label="实时监控大屏">
      <div className="dash">
        <header>
          <div className="monitor-brand">
            <Activity size={24} />
          </div>
          <h2>实时监控</h2>
          <span className={ok ? "live" : "stale"}>
            {error
              ? "数据中断"
              : !data || !nodes.length
                ? "等待采样"
                : ok
                  ? "实时更新"
                  : "节点异常"}
          </span>
          <div className="spacer" />
          <time>{data && clock(now)}</time>
          {document.fullscreenEnabled && (
            <button
              className="icon"
              title="切换全屏"
              onClick={() => {
                (full
                  ? document.exitFullscreen()
                  : document.querySelector(".monitor").requestFullscreen()
                ).catch(() => fail("浏览器不支持全屏"));
              }}
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
          )}
          <button className="icon" title="退出大屏" onClick={onClose}>
            <X />
          </button>
        </header>
        {error && (
          <p className="error">刷新失败，当前显示上一次结果。{error}</p>
        )}
        <div className="cards">
          {[
            [
              Radio,
              "实时连接",
              live.length ? sum(live, "links") : null,
              "WebSocket",
            ],
            [UsersRound, "在线用户", data?.online, "近 55 秒心跳去重"],
            [MessageCircle, "消息总量", data?.day, "过去 24 小时"],
            [Video, "视频通话", data?.calls, "正在通话"],
          ].map(([Icon, title, value, note]) => (
            <section key={title}>
              <Icon size={21} />
              <h4>{title}</h4>
              <strong>{value?.toLocaleString() ?? "—"}</strong>
              <small>{note}</small>
            </section>
          ))}
        </div>
        <div className="chart-grid">
          <section>
            <div className="row">
              <h3>消息吞吐量</h3>
              <div className="segments">
                {[60, 300].map((s) => (
                  <button
                    className={s === period ? "on" : ""}
                    key={s}
                    onClick={() => range(s)}
                  >
                    {s / 60} 分钟
                  </button>
                ))}
              </div>
            </div>
            <div className="keys">
              <span>写入 {sum(live, "sent") / 2} 条/秒</span>
              <span>推送 {sum(live, "push") / 2} 帧/秒</span>
            </div>
            <Graph data={rates} now={now} />
            <div className="axis">
              {[4, 3, 2, 1, 0].map((i) => (
                <small key={i}>
                  {now ? clock(now - (period * i) / 4) : "—"}
                </small>
              ))}
            </div>
          </section>
          <section className="services">
            <h3>服务状态</h3>
            {[
              [
                Database,
                "PostgreSQL",
                live.length && live.every((s) => s.db >= 0)
                  ? ms(Math.max(...live.map((s) => s.db)))
                  : "不可用",
              ],
              [
                Server,
                "Redis",
                live.length && live.every((s) => s.cache >= 0)
                  ? ms(Math.max(...live.map((s) => s.cache)))
                  : "不可用",
              ],
              [
                Orbit,
                "本地推理",
                model && model !== "offline" ? model : "不可用",
              ],
            ].map(([Icon, title, text]) => (
              <div key={title}>
                <Icon size={18} />
                <span>
                  {title}
                  <small>{text}</small>
                </span>
                <b className={text === "不可用" ? "bad" : ""} />
              </div>
            ))}
            <div className="totals">
              <span>
                AI 回答<b>{sum(windowed, "ai")}</b>
              </span>
              <span>
                特效消息<b>{sum(windowed, "effects")}</b>
              </span>
            </div>
          </section>
        </div>
        <h3 className="cluster">
          应用节点{" "}
          <small>
            {live.length} / {nodes.length} 在线
          </small>
        </h3>
        <div className="machines">
          {nodes.map((n) => (
            <section key={n.node}>
              <div className="row">
                <Cpu size={20} />
                <strong>{n.node}</strong>
                <small>
                  {now - n.at < 7 ? n.links + " 条连接" : "心跳超时"}
                </small>
              </div>
              <Gauge name="CPU" v={n.cpu} />
              <Gauge name="内存" v={n.memory} />
              <div className="row">
                <small>数据库 {ms(n.db)}</small>
                <small>缓存 {ms(n.cache)}</small>
              </div>
            </section>
          ))}
        </div>
        <p>
          每 2 秒采样 · 推送统计包含聊天和状态事件 ·
          服务延迟取在线应用节点中的最大值
        </p>
      </div>
    </div>
  );
}
