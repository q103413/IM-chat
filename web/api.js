import { useRef, useState, useEffect, useCallback } from "react";

export async function api(path, data) {
  const file = data instanceof FormData;
  const res = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    headers: data
      ? {
          "X-Lumen": "1",
          ...(file ? {} : { "Content-Type": "application/json" }),
        }
      : {},
    body: data ? (file ? data : JSON.stringify(data)) : undefined,
  });
  const content = await res.json().catch(() => null);
  if (!res.ok || !content)
    throw Object.assign(new Error(content?.error || "网络连接异常，请重试"), {
      code: res.status,
    });
  return content;
}
export const action = (op, opts) => api("action", { op, ...opts });
export const historyOf = (params) =>
  api("messages?" + new URLSearchParams(params));
function merge(list, add) {
  let m = new Map(list.map((x) => [x.id, x]));
  for (let it of add) m.set(it.id, { ...m.get(it.id), ...it });
  return [...m.values()].sort((a, b) => a.id - b.id);
}
export function useChat(alert) {
  const [data, setData] = useState(null),
    [current, setCurrent] = useState(0),
    [list, setList] = useState([]),
    [more, setMore] = useState(false),
    [status, setStatus] = useState("正在连接"),
    [typing, setTyping] = useState(0);
  const socket = useRef(null),
    cur = useRef(0),
    version = useRef(0),
    session = useRef(null),
    timer = useRef(),
    typeTimer = useRef(),
    init = useRef(false);
  const refresh = useCallback(async () => {
    const v = ++version.current;
    const d = await api("state?init=1");
    if (d.login) {
      if (session.current) {
        location.reload();
        return;
      }
      if (d.demo && !localStorage.signedOut) {
        await api("auth", { op: "demo" });
        return refresh();
      }
      setData(false);
      return;
    }
    if (v !== version.current) return;
    if (session.current && d.me !== session.current) {
      location.reload();
      return;
    }
    session.current = d.me;
    setData(d);
    if (!cur.current && d.rooms.length) {
      const last = Number(localStorage["room" + d.me]);
      choose(d.rooms.find((r) => r.id === last)?.id || d.rooms[0].id);
    }
    return d;
  }, []);
  function choose(id) {
    if (id === cur.current) return;
    localStorage["room" + session.current] = id;
    cur.current = id;
    setCurrent(id);
    setTyping(0);
    setList([]);
    setMore(false);
    latest(id, true);
  }
  async function latest(id, first = false) {
    if (!id) return;
    try {
      const a = await historyOf({ room: id });
      if (id !== cur.current) return;
      setList((l) => {
        if (a.length === 60 && l.length && l.at(-1).id < a.at(-1).id)
          return merge([], a);
        return merge(l, a);
      });
      if (first || a.length === 60) setMore(a.length === 60);
    } catch (e) {
      alert(e.message);
    }
  }
  async function older() {
    const id = cur.current;
    if (!list.length || !more) return;
    const a = await historyOf({ room: id, before: list[0].id });
    if (id === cur.current) {
      setList((l) => merge(l, a));
      setMore(a.length === 60);
    }
  }
  function receive(m) {
    if (cur.current === m.room) setList((l) => merge(l, [m]));
  }
  function later() {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => refresh().catch(() => {}), 180);
  }
  useEffect(() => {
    if (init.current) return;
    init.current = true;
    async function boot() {
      try {
        await refresh();
      } catch (e) {
        if (e.code === 401) {
          setData(false);
        } else {
          setStatus("重新连接中");
          setTimeout(boot, 2000);
        }
      }
    }
    boot();
  }, []);
  useEffect(() => {
    if (!data?.me) return;
    let live = true,
      retry,
      attempt = 0;
    const sync = () => {
      refresh().catch((e) => {
        if (e.code === 401) location.reload();
      });
      latest(cur.current);
    };
    function open() {
      if (!live) return;
      const s = new WebSocket(
        (location.protocol === "https:" ? "wss://" : "ws://") +
          location.host +
          "/ws",
      );
      socket.current = s;
      s.onclose = () => {
        s.link = null;
        if (live) {
          window.dispatchEvent(
            new CustomEvent("lumen:call", { detail: { op: "disconnected" } }),
          );
          setStatus("重新连接中");
          retry = setTimeout(
            open,
            Math.min(15000, 700 * 2 ** attempt++) + Math.random() * 500,
          );
        }
      };
      s.onmessage = (e) => {
        let ev = JSON.parse(e.data);
        if (ev.type === "ready") {
          s.link = ev.link;
          attempt = 0;
          setStatus("在线");
          sync();
          return;
        }
        if (ev.type === "call") {
          window.dispatchEvent(new CustomEvent("lumen:call", { detail: ev }));
          return;
        }
        if (ev.type === "resync") {
          sync();
          return;
        }
        if (ev.type === "typing") {
          if (ev.room === cur.current && ev.uid !== data.me) {
            clearTimeout(typeTimer.current);
            setTyping(ev.uid);
            typeTimer.current = setTimeout(() => setTyping(0), 2800);
          }
          return;
        }
        if (ev.type === "new") {
          receive(ev.message);
          if (ev.room === cur.current && ev.message.kind === "effect") {
            window.dispatchEvent(
              new CustomEvent("lumen:effect", { detail: ev.message }),
            );
          }
          if (ev.room === cur.current) setTyping(0);
          setData((prev) => ({
            ...prev,
            rooms: prev.rooms
              .map((r) => {
                const m = ev.message;
                if (r.id !== ev.room || m.id <= r.last) return r;
                return {
                  ...r,
                  at: m.at,
                  body: m.body,
                  sender: m.sender,
                  lastkind: m.kind,
                  last: m.id,
                  unread: r.unread + Number(m.sender !== data.me),
                };
              })
              .sort(
                (a, b) =>
                  Number(b.pinned) - Number(a.pinned) || b.last - a.last,
              ),
          }));
        }
        if (ev.type === "seen") {
          setData((prev) => ({
            ...prev,
            rooms: prev.rooms.map((r) =>
              r.id !== ev.room
                ? r
                : {
                    ...r,
                    members: {
                      ...r.members,
                      [ev.uid]: Math.max(r.members[ev.uid], ev.id),
                    },
                    unread:
                      ev.uid === data.me && ev.id >= r.last ? 0 : r.unread,
                  },
            ),
          }));
          return;
        }
        if (ev.type === "update" && cur.current === ev.room) latest(ev.room);
        later();
      };
    }
    open();
    const wake = () => {
      if (!document.hidden) sync();
    };
    const period = setInterval(wake, 25000);
    document.addEventListener("visibilitychange", wake);
    return () => {
      live = false;
      socket.current?.close();
      clearInterval(period);
      clearTimeout(retry);
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [data?.me]);
  const last = list.at(-1)?.id;
  useEffect(() => {
    if (!last) return;
    const read = () => {
      if (!document.hidden && document.querySelector("article")?.offsetWidth)
        action("seen", { room: current, id: last }).catch(() => {});
    };
    const t = setTimeout(read, 160);
    document.addEventListener("visibilitychange", read);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", read);
    };
  }, [last, current]);
  return {
    data,
    current,
    list,
    more,
    older,
    choose,
    latest,
    receive,
    refresh,
    typing,
    status,
    link: () => socket.current?.link,
    signal: () => {
      if (socket.current?.readyState === 1)
        socket.current.send(JSON.stringify({ type: "typing", room: current }));
    },
  };
}
