import React, { useEffect, useRef, useState } from "react";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ArrowUpRight,
  ArrowDownLeft,
  X,
} from "lucide-react";
import { api, action } from "./api";

const labels = {
  ringing: "等待对方接听",
  incoming: "邀请你视频通话",
  preparing: "正在打开摄像头",
  connecting: "正在连接",
  active: "通话中",
  ended: "通话已结束",
  declined: "已拒接",
  cancelled: "已取消",
  missed: "无人接听",
  taken: "已在其他窗口处理",
  lost: "通话连接中断",
};
const duration = (sec) =>
  [Math.floor(sec / 60), sec % 60]
    .map((t) => String(t).padStart(2, "0"))
    .join(":");
function stop(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}
function send(call, op, sdp) {
  return api("call", {
    id: call.id,
    link: call.link,
    op,
    sdp,
    room: call.room,
  });
}
// Gather host candidates before forwarding the description over the authenticated channel.
async function negotiate(call, type) {
  const pc = call.pc;
  await pc.setLocalDescription(
    type === "offer" ? await pc.createOffer() : await pc.createAnswer(),
  );
  if (pc.iceGatheringState !== "complete")
    await new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        pc.onicegatheringstatechange = null;
        resolve();
      };
      const timer = setTimeout(finish, 3500);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") finish();
      };
    });
  if (!call.done) await send(call, type, pc.localDescription.sdp);
}
const supported =
  window.isSecureContext &&
  !!navigator.mediaDevices?.getUserMedia &&
  !!window.RTCPeerConnection;
export default function VideoCalls({
  open,
  onClose,
  room,
  users,
  me,
  link,
  Face,
  tip,
}) {
  const current = useRef(null),
    local = useRef(),
    remote = useRef(),
    handler = useRef();
  const [view, render] = useState(null),
    [history, update] = useState([]),
    [seconds, tick] = useState(0),
    [blocked, block] = useState(false);
  const paint = (c, phase) => {
    if (!c.done) {
      if (phase) c.phase = phase;
      render({ ...c });
    }
  };
  useEffect(() => {
    if (!open || !room) return;
    let live = true;
    update([]);
    api("calls?room=" + room.id)
      .then((d) => {
        if (live) update(d);
      })
      .catch((e) => tip(e.message));
    return () => {
      live = false;
    };
  }, [open, room?.id]);
  function finish(c, notify = true, message) {
    if (!c || c.done) return;
    c.done = true;
    clearInterval(c.clock);
    clearTimeout(c.timeout);
    c.pc?.close();
    stop(c.media);
    if (notify && c.id) send(c, "hangup").catch(() => {});
    if (current.current === c) {
      current.current = null;
      render(null);
      block(false);
      tick(0);
      if (message) tip(message);
    }
  }
  function fail(c, e) {
    const message = {
      NotAllowedError: "请允许使用摄像头和麦克风",
      NotFoundError: "未找到摄像头或麦克风",
      NotReadableError: "设备被占用或暂时不可用",
    }[e.name];
    finish(c, true, message || e.message || "通话连接失败");
  }
  function setup(c) {
    const pc = (c.pc = new RTCPeerConnection({ iceServers: [] }));
    c.media.getTracks().forEach((track) => pc.addTrack(track, c.media));
    pc.ontrack = ({ streams }) => {
      if (!remote.current || c.done) return;
      remote.current.srcObject = streams[0];
      remote.current.play().catch(() => {
        if (!c.done) block(true);
      });
    };
    pc.onconnectionstatechange = () => {
      if (c.done) return;
      if (pc.connectionState === "failed") finish(c, true, labels.lost);
      if (pc.connectionState === "connected" && !c.clock) {
        clearTimeout(c.timeout);
        paint(c, "active");
        const start = Date.now();
        send(c, "connected").catch((e) => fail(c, e));
        let last = 0;
        c.clock = setInterval(() => {
          const elapsed = Math.floor((Date.now() - start) / 1000);
          tick(elapsed);
          if (elapsed - last >= 9) {
            last = elapsed;
            send(c, "heartbeat").catch((e) => fail(c, e));
          }
        }, 1000);
      }
    };
  }
  async function start(peer, incoming) {
    if (!supported || !link()) {
      tip("请检查实时连接或浏览器权限");
      return;
    }
    if (!incoming && current.current) return;
    const c = incoming || { peer, link: link(), room: room.id };
    current.current = c;
    onClose();
    paint(c, "preparing");
    try {
      if (!incoming && !room.peer)
        c.room = (await action("direct", { users: [peer.id] })).room;
      if (c.done) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: "user",
        },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (c.done) {
        stop(stream);
        return;
      }
      c.media = stream;
      setup(c);
      if (incoming) {
        clearTimeout(c.timeout);
        paint(c, "connecting");
        await send(c, "accept");
      } else {
        c.waiting = true;
        const d = await send(c, "invite");
        c.id = d.id;
        c.waiting = false;
        if (c.done) {
          send(c, "hangup").catch(() => {});
          return;
        }
        paint(c, "ringing");
        // A peer may respond over WebSocket before our HTTP invite returns.
        if (c.early?.id === c.id) {
          await handler.current(c.early);
          return;
        }
      }
      if (!c.done && !c.clock)
        c.timeout = setTimeout(() => finish(c, true, "连接超时"), 45000);
    } catch (e) {
      fail(c, e);
    }
  }
  handler.current = async (ev) => {
    const c = current.current;
    if (ev.op === "invite" && !c) {
      const call = {
        id: ev.id,
        link: link(),
        room: ev.room,
        peer: users[ev.from],
        from: ev.from,
      };
      current.current = call;
      onClose();
      paint(call, "incoming");
      call.timeout = setTimeout(() => finish(call, false), 43000);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      return;
    }
    if (!c) return;
    if (ev.op === "disconnected") {
      finish(c, false, labels.lost);
      return;
    }
    if (c.waiting) {
      c.early = ev;
      return;
    }
    if (ev.id !== c.id) return;
    try {
      switch (ev.op) {
        case "accept":
          paint(c, "connecting");
          clearTimeout(c.timeout);
          c.timeout = setTimeout(() => finish(c, true, "连接超时"), 37000);
          await negotiate(c, "offer");
          break;
        case "offer":
        case "answer":
          await c.pc.setRemoteDescription({ type: ev.op, sdp: ev.sdp });
          if (ev.op === "offer" && !c.done) await negotiate(c, "answer");
          break;
        default:
          finish(c, false, labels[ev.op]);
      }
    } catch (e) {
      fail(c, e);
    }
  };
  useEffect(() => {
    const listener = (e) => handler.current(e.detail);
    function leave() {
      const c = current.current;
      if (!c) return;
      if (c.id && c.phase !== "incoming")
        fetch("/api/call", {
          method: "POST",
          keepalive: true,
          headers: { "Content-Type": "application/json", "X-Lumen": "1" },
          body: JSON.stringify({ op: "hangup", link: c.link, id: c.id }),
        }).catch(() => {});
      finish(c, false);
    }
    window.addEventListener("lumen:call", listener);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("lumen:call", listener);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);
  useEffect(() => {
    if (local.current && view?.media) local.current.srcObject = view.media;
  }, [view?.media]);
  function toggle(kind) {
    const c = current.current;
    const track = c.media.getTracks().find((t) => t.kind === kind);
    track.enabled = !track.enabled;
    c[kind + "Off"] = !track.enabled;
    paint(c);
  }
  const hint = !supported && (
    <p className="call-hint">
      视频需要支持 WebRTC 的安全页面。请使用
      HTTPS，或在已启动本机代理的电脑上打开{" "}
      <a href="http://127.0.0.1:9080">本机入口</a>。
    </p>
  );
  if (view) {
    const incoming = view.phase === "incoming",
      active = view.phase === "active",
      peer = view.peer || users[view.from];
    return (
      <div className="call-layer veil" role="dialog" aria-label="视频通话">
        <section className={"call-stage " + (active ? "connected" : "")}>
          <video className="remote-video" ref={remote} playsInline autoPlay />
          <div className="call-person">
            <div className="call-pulse">
              <Face u={peer} size={88} />
            </div>
            <h2>{peer?.name || "新联系人"}</h2>
            <p>{active ? duration(seconds) : labels[view.phase]}</p>
            {hint}
            {incoming && me.demo && (
              <p>体验账号由多人共用，请确认对方身份后再接听。</p>
            )}
          </div>
          {view.media && (
            <video
              className={"local-video " + (view.videoOff ? "camera-off" : "")}
              ref={local}
              muted
              playsInline
              autoPlay
            />
          )}
          {blocked && (
            <button
              className="primary resume"
              onClick={() => remote.current.play().then(() => block(false))}
            >
              播放对方视频
            </button>
          )}
          <div className="call-controls">
            {view.media && (
              <button
                onClick={() => toggle("audio")}
                aria-label={view.audioOff ? "打开麦克风" : "静音"}
              >
                {view.audioOff ? <MicOff /> : <Mic />}
              </button>
            )}
            <button
              className="end-call"
              aria-label={incoming ? "拒接" : "挂断"}
              onClick={() => finish(current.current)}
            >
              <PhoneOff />
            </button>
            {incoming && (
              <button
                disabled={!supported}
                className="accept-call"
                aria-label="接听"
                onClick={() => start(null, current.current)}
              >
                <Phone />
              </button>
            )}
            {view.media && (
              <button
                onClick={() => toggle("video")}
                aria-label={view.videoOff ? "打开摄像头" : "关闭摄像头"}
              >
                {view.videoOff ? <VideoOff /> : <Video />}
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }
  if (!open || !room) return null;
  return (
    <div
      className="veil"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <section className="modal dial" role="dialog" aria-label="发起视频通话">
        <div className="row">
          <h2>视频通话</h2>
          <span className="spacer" />
          <button className="icon" title="关闭通话窗口" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        <p>
          {room.peer
            ? "拨打时将申请摄像头和麦克风权限。"
            : "选择一位成员，发起一对一视频通话。"}
        </p>
        {me.demo && <p>体验账号由多人共用，建议使用个人账号通话。</p>}
        {hint}
        <div className="dial-list">
          {room.people
            .filter((u) => u.id !== me.id)
            .map((u) => (
              <button
                key={u.id}
                disabled={!supported}
                aria-label={"呼叫 " + u.name}
                onClick={() => start(u)}
              >
                <Face u={u} online={u.online} />
                <div>
                  {u.name}
                  <small>{u.online ? "在线" : "离线"}</small>
                </div>
                <Video size={21} />
              </button>
            ))}
        </div>
        {room.peer && (
          <>
            <h3>最近通话</h3>
            {!history.length && <small>暂无通话记录</small>}
            {history.map((h) => (
              <div className="call-log" key={h.id}>
                {h.caller === me.id ? (
                  <ArrowUpRight size={17} />
                ) : (
                  <ArrowDownLeft size={17} />
                )}
                <span>
                  {labels[h.status]}{" "}
                  {h.connected &&
                    h.ended &&
                    duration(
                      Math.floor(
                        (Date.parse(h.ended) - Date.parse(h.connected)) / 1000,
                      ),
                    )}
                </span>
                <small>
                  {new Date(h.started).toLocaleString("zh-CN", {
                    hour12: false,
                  })}
                </small>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
