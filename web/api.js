import { useRef, useState, useEffect, useCallback } from "react";

export async function api(path, data, signal) {
  const file = data instanceof FormData;
  const res = await fetch("/api/" + path, {
    signal,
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
export const historyOf = (params, signal) =>
  api("messages?" + new URLSearchParams(params), undefined, signal);
export const pageSize = 60;

// A message can be visible both as a bubble and as a quote in older pages.
export function replaceMessage(list, message) {
  let changed = false;
  const result = list.map((m) => {
    if (m.id === message.id) {
      changed = true;
      return message;
    }
    if (m.reply?.id !== message.id) return m;
    const { id, sender, kind, body } = message;
    const reply = {
      id,
      sender,
      kind,
      body: Array.from(body).slice(0, 100).join(""),
    };
    if (m.reply.body === reply.body && m.reply.kind === kind) return m;
    changed = true;
    return { ...m, reply };
  });
  return changed ? result : list;
}

function merge(list, add) {
  if (!add.length) return list;
  if (add.length === 1 && (!list.length || list.at(-1).id < add[0].id))
    return [...list, add[0]];
  let m = new Map(list.map((x) => [x.id, x]));
  for (let it of add) m.set(it.id, { ...m.get(it.id), ...it });
  return [...m.values()].sort((a, b) => a.id - b.id);
}
export function useChat(alert, showOtherRooms) {
  const [data, setData] = useState(null),
    [current, setCurrent] = useState(0),
    [list, setList] = useState([]),
    [more, setMore] = useState(false),
    [anchor, setAnchor] = useState(0),
    [paging, setPaging] = useState(false),
    [historyError, setHistoryError] = useState(""),
    [status, setStatus] = useState("正在连接"),
    [typing, setTyping] = useState(0);
  const socket = useRef(null),
    cur = useRef(0),
    view = useRef(null),
    crossRoom = useRef(showOtherRooms),
    updates = useRef(new Map()),
    version = useRef(0),
    session = useRef(null),
    timer = useRef(),
    typeTimer = useRef(),
    init = useRef(false);
  useEffect(() => {
    crossRoom.current = showOtherRooms;
  }, [showOtherRooms]);
  const refresh = useCallback(async () => {
    const v = ++version.current;
    const d = await api("state?init=1");
    if (v !== version.current) return;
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
  function choose(id, target = 0) {
    view.current?.controller.abort();
    const page = { room: id, target, controller: new AbortController() };
    view.current = page;
    localStorage["room" + session.current] = id;
    cur.current = id;
    setCurrent(id);
    setAnchor(target);
    setTyping(0);
    setList([]);
    setMore(false);
    loadPage(page);
  }
  async function loadPage(page, direction = "", cursor, beforeInsert) {
    if (!page || page.changes) return;
    const { room, target, controller } = page;
    const fetchPage = (params) =>
      historyOf({ room, ...params }, controller.signal);
    // Replay edits that complete while this page is still in flight.
    page.changes = new Map();
    const reconcile = (rows) => {
      for (const message of page.changes.values())
        rows = replaceMessage(rows, message);
      return rows;
    };
    setPaging(true);
    setHistoryError("");
    try {
      // Keep history contiguous even when the target is years away from
      // the live conversation. Never fetch the intervening pages to jump.
      if (target && !direction) {
        const [past, future] = await Promise.all([
          fetchPage({ before: target + 1 }),
          fetchPage({ after: target }),
        ]);
        if (page !== view.current) return;
        if (past[0]?.id !== target) throw Error("找不到这条消息");
        setList(reconcile([...past.reverse(), ...future]));
        setMore(past.length === pageSize);
        page.loaded = true;
        return;
      }
      const rows = await fetchPage(direction ? { [direction]: cursor } : {});
      if (page !== view.current) return;
      const a = reconcile(rows);
      if (direction === "before" && a.length) beforeInsert?.();
      setList((l) => {
        if (
          !direction &&
          a.length === pageSize &&
          l.length &&
          l.at(-1).id < a.at(-1).id
        )
          return merge([], a);
        return merge(l, a);
      });
      if (direction === "before" || !page.loaded)
        setMore(a.length === pageSize);
      else if (!direction && a.length === pageSize && page.last < a.at(-1).id)
        setMore(true);
      if (!direction) {
        page.loaded = true;
        page.last = a[0]?.id || 0;
      }
    } catch (e) {
      if (page !== view.current) return;
      if (!direction && !page.loaded) setHistoryError(e.message);
      else alert(e.message);
    } finally {
      page.changes = null;
      if (page === view.current) setPaging(false);
    }
  }
  function latest(id) {
    if (id && id === cur.current && !view.current.target)
      loadPage(view.current);
  }
  function older(beforeInsert) {
    if (list.length && more)
      loadPage(view.current, "before", list[0].id, beforeInsert);
  }
  function newer() {
    if (list.length && anchor) loadPage(view.current, "after", list.at(-1).id);
  }
  function receive(m) {
    if (cur.current === m.room && !view.current.target)
      setList((l) => (l.some((item) => item.id === m.id) ? l : merge(l, [m])));
  }
  // A successful local action and its WebSocket echo can arrive in either
  // order. Coalesce them, then refresh exactly the affected message.
  function updated(room, id) {
    const pending = updates.current;
    clearTimeout(pending.get(id));
    const task = setTimeout(async () => {
      try {
        const [m] = await historyOf({ room, id });
        if (!m || pending.get(id) !== task) return;
        if (cur.current === room) {
          view.current.changes?.set(id, m);
          setList((l) => replaceMessage(l, m));
        }
        window.dispatchEvent(new CustomEvent("lumen:message", { detail: m }));
      } catch (e) {
        if (pending.get(id) === task) alert(e.message);
      } finally {
        if (pending.get(id) === task) pending.delete(id);
      }
    }, 60);
    pending.set(id, task);
  }
  function refreshSoon() {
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
      connected = false,
      attempt = 0;
    const sync = (reconnect = false) => {
      refresh().catch((e) => {
        if (e.code === 401) location.reload();
      });
      if (reconnect) window.dispatchEvent(new Event("lumen:resync"));
      if (reconnect && view.current?.target) loadPage(view.current);
      else latest(cur.current);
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
          sync(connected);
          connected = true;
          return;
        }
        if (ev.type === "call") {
          window.dispatchEvent(new CustomEvent("lumen:call", { detail: ev }));
          return;
        }
        if (ev.type === "resync") {
          sync(true);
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
          window.dispatchEvent(
            new CustomEvent("lumen:message", { detail: ev.message }),
          );
          if (
            ev.room === cur.current &&
            !view.current.target &&
            ev.message.kind === "effect"
          ) {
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
        if (ev.type === "update") {
          if (cur.current === ev.room || crossRoom.current)
            updated(ev.room, ev.id);
          if (ev.op === "react" || ev.op === "star") return;
        }
        refreshSoon();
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
      clearTimeout(typeTimer.current);
      for (const task of updates.current.values()) clearTimeout(task);
      updates.current.clear();
      view.current?.controller.abort();
      document.removeEventListener("visibilitychange", wake);
    };
  }, [data?.me]);
  const last = list.at(-1)?.id;
  useEffect(() => {
    if (!last || anchor) return;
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
  }, [last, current, anchor]);
  return {
    data,
    current,
    list,
    more,
    older,
    newer,
    anchor,
    paging,
    historyError,
    retryHistory: () => loadPage(view.current),
    updated,
    choose,
    latest,
    receive,
    refresh,
    refreshSoon,
    typing,
    status,
    link: () => socket.current?.link,
    signal: () => {
      if (socket.current?.readyState === 1)
        socket.current.send(JSON.stringify({ type: "typing", room: current }));
    },
  };
}
