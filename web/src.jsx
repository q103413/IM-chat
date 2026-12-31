import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useMemo,
} from "react";
import { createRoot } from "react-dom/client";
import {
  MessageCircle,
  Sparkles,
  Video,
  Orbit,
  Activity,
  PartyPopper,
  UsersRound,
  Star,
  FolderClosed,
  Settings,
  Plus,
  Search,
  X,
  Check,
  CheckCheck,
  Pin,
  BellOff,
  ChevronRight,
  ChevronDown,
  Smile,
  Image as ImageIcon,
  Paperclip,
  Send,
  PanelRight,
  MoreHorizontal,
  ArrowLeft,
  Reply,
  Copy,
  Trash2,
  Pencil,
  AtSign,
  Moon,
  Sun,
  LogOut,
  Download,
  FileText,
  Camera,
  Coffee,
  Palette,
  Megaphone,
  ArrowDown,
  SquarePen,
  WifiOff,
  History,
  MessageCircleMore,
  FileImage,
} from "lucide-react";
import { api, action, useChat } from "./api";
import useResults from "./useResults";
import "@fontsource-variable/noto-sans-sc";
import "./style.css";
import { Landscape, burst } from "./landscape";
import "./aurora.css";
import Assistant from "./Assistant";
import Monitor from "./Monitor";
import VideoCalls from "./VideoCalls";
import { EffectLayer, EffectCard, presets } from "./Effects";
import "./features.css";

const pad = (n) => String(n).padStart(2, "0");
function dateKey(v) {
  return new Date(v).toLocaleDateString("zh-CN");
}
function time(v, day = false) {
  if (!v) return "";
  let t = new Date(v),
    y = new Date();
  if (day && dateKey(t) !== dateKey(y)) {
    y.setDate(y.getDate() - 1);
    return dateKey(t) === dateKey(y)
      ? "昨天"
      : t.getMonth() + 1 + "月" + t.getDate() + "日";
  }
  return pad(t.getHours()) + ":" + pad(t.getMinutes());
}
const fmt = (n) =>
  n > 1048576
    ? (n / 1048576).toFixed(1) + " MB"
    : n > 1024
      ? Math.ceil(n / 1024) + " KB"
      : n + " B";
const preview = (kind, body) =>
  ({ file: "[文件] " + body, image: "[图片]", removed: "消息已撤回" })[kind] ||
  body ||
  "开始聊天吧";
const emoji = [
  "👍",
  "❤️",
  "😂",
  "👏",
  "🔥",
  "🎉",
  "😍",
  "😆",
  "🥹",
  "😊",
  "🥰",
  "🥳",
  "😎",
  "🤩",
  "😁",
  "🤔",
  "🙌",
  "🙏",
  "👌",
  "🤝",
  "💪",
  "💡",
  "✨",
  "🌿",
  "🌻",
  "☕",
  "🍉",
  "🍰",
  "🏕️",
  "🚀",
  "✅",
  "🐱",
];
const modeTitles = {
  chats: "消息",
  users: "联系人",
  stars: "收藏",
  files: "文件",
};
function Icon({
  icon: Tag,
  title,
  onClick,
  active,
  children,
  className = "",
  size = 20,
  ...props
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={"icon " + className + (active ? " active" : "")}
      {...props}
    >
      {Tag && <Tag size={size} strokeWidth={1.85} />} {children}
    </button>
  );
}
function Face({ u, size = 40, online = false }) {
  if (!u) return null;
  return (
    <span
      className="face"
      style={{
        width: size,
        height: size,
        backgroundPosition:
          (u.avatar % 3) * 50 + "% " + Math.floor(u.avatar / 3) * 50 + "%",
      }}
    >
      {online && <i />}
    </span>
  );
}
function RoomIcon({ r, size = 45 }) {
  if (!r) return null;
  if (r.peer) return <Face u={r.peer} size={size} online={r.peer.online} />;
  let Tag =
    { design: Palette, coffee: Coffee, photo: Camera }[r.icon] || UsersRound;
  return (
    <span
      className={"group-icon " + r.icon}
      style={{ width: size, height: size }}
    >
      {r.icon !== "camp" && <Tag size={size * 0.53} strokeWidth={1.8} />}
    </span>
  );
}
function IconFile({ m }) {
  return (
    <span className={"fileicon " + m.kind}>
      {m.kind === "image" ? <FileImage size={22} /> : <FileText size={22} />}
    </span>
  );
}
function Modal({ title, close, children, cls = "" }) {
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section className={"modal " + cls} role="dialog" aria-label={title}>
        <div className="row">
          <h2>{title}</h2>
          <Icon title="关闭" icon={X} onClick={close} />
        </div>
        {children}
      </section>
    </div>
  );
}
function SearchBox({ value, onChange, placeholder, autoFocus = false }) {
  return (
    <label className="search">
      <Search size={17} />
      <input
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      {value ? (
        <Icon title="清空" size={15} icon={X} onClick={() => onChange("")} />
      ) : (
        !autoFocus && <kbd>Ctrl K</kbd>
      )}
    </label>
  );
}
function Empty({ children }) {
  return (
    <div className="empty">
      <MessageCircleMore size={31} strokeWidth={1.45} />
      <span>{children}</span>
    </div>
  );
}
function ResultsFooter({ results, children }) {
  const { busy, error, more, rows, load } = results;
  if (busy)
    return (
      <p className="page-status" role="status">
        正在加载…
      </p>
    );
  if (error || more)
    return (
      <button className="page-more" onClick={load}>
        {error ? error + "，点击重试" : "加载更多"}
      </button>
    );
  return !rows.length && children ? <Empty>{children}</Empty> : null;
}
function Avatars({ value, onChange }) {
  return (
    <div className="avpick">
      {Array.from({ length: 9 }, (_, i) => (
        <button
          type="button"
          aria-label={"头像 " + (i + 1)}
          key={i}
          className={value === i ? "chosen" : ""}
          onClick={() => onChange(i)}
        >
          <Face u={{ avatar: i }} size={32} />
        </button>
      ))}
    </div>
  );
}
async function sign(params) {
  await api("auth", params);
  if (params.op === "logout" || params.op !== "demo")
    localStorage.signedOut = "1";
  else delete localStorage.signedOut;
  location.reload();
}
function Login({ back, initial }) {
  const [register, toggle] = useState(initial === "register"),
    [form, update] = useState({
      avatar: 0,
      name: "",
      handle: "",
      password: "",
    }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e, op) {
    e.preventDefault();
    setBusy(true);
    try {
      await sign({ ...form, op });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  const input = (key, label, type = "text") => (
    <label className="field">
      {label}
      <input
        type={type}
        autoComplete={
          key === "password"
            ? register
              ? "new-password"
              : "current-password"
            : "off"
        }
        value={form[key]}
        placeholder={
          key === "password"
            ? "至少 8 位"
            : key === "handle"
              ? "字母、数字或下划线"
              : "你的昵称"
        }
        onChange={(e) => update({ ...form, [key]: e.target.value })}
        required
      />
    </label>
  );
  return (
    <div className="login">
      <form
        onSubmit={(e) => submit(e, register ? "register" : "login")}
        className="modal login-form"
      >
        {back && (
          <Icon title="返回" className="corner" icon={X} onClick={back} />
        )}
        <img src="/logo.svg" width="50" />
        <h1>{register ? "创建账号" : "登录微光"}</h1>
        {register && (
          <>
            {input("name", "昵称")}
            <Avatars
              value={form.avatar}
              onChange={(v) => update({ ...form, avatar: v })}
            />
          </>
        )}
        {input("handle", "账号")}
        {input("password", "密码", "password")}
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>
          {register ? "注册并进入" : "登录"}
        </button>
        <div className="row">
          <button
            type="button"
            onClick={() => {
              toggle(!register);
              setError("");
            }}
          >
            {register ? "已有账号？登录" : "注册新账号"}
          </button>
          <button type="button" onClick={(e) => submit(e, "demo")}>
            进入体验空间
          </button>
        </div>
      </form>
    </div>
  );
}
function App() {
  const [toast, notify] = useState(""),
    to = useRef();
  function tip(s) {
    notify(s);
    clearTimeout(to.current);
    to.current = setTimeout(() => notify(""), 2600);
  }
  const [mode, setMode] = useState("chats"),
    [filter, setFilter] = useState("全部"),
    [q, search] = useState(""),
    [panel, show] = useState(null),
    [dial, setDial] = useState(false),
    [mobile, setMobile] = useState(false),
    [detail, details] = useState(innerWidth >= 1280),
    [dark, setDark] = useState(localStorage.lumenTheme !== "day"),
    [effects, setEffects] = useState(
      localStorage.lumenMotion !== "off" &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  useEffect(() => {
    const wide = window.matchMedia("(min-width:1280px)");
    const sync = () => details(wide.matches);
    wide.addEventListener("change", sync);
    return () => wide.removeEventListener("change", sync);
  }, []);
  const [groupName, nameGroup] = useState(""),
    [picked, pick] = useState([]),
    [searchPeople, look] = useState(""),
    [profile, updateProfile] = useState({}),
    [notice, setNotice] = useState("");
  const [find, query] = useState("");
  const searching = mode === "chats" && !!q.trim();
  const inSidebar = searching || mode === "stars" || mode === "files";
  const chat = useChat(tip, inSidebar);
  const { data, current, choose, list, more, older, status, anchor, paging } =
    chat;
  const sidebar = useResults(!!data && inSidebar, mode, 0, q);
  const history = useResults(panel === "history", "", current, find);
  const files = useResults(
    !!current && (detail || panel === "shared"),
    "files",
    current,
  );
  const resources = files.rows;
  const [draft, write] = useState(""),
    [context, quote] = useState(null),
    [popup, pop] = useState(null),
    [pending, select] = useState(null),
    [busy, setBusy] = useState(false),
    [bottom, jump] = useState(false);
  const feed = useRef(),
    input = useRef(),
    imageInput = useRef(),
    fileInput = useRef(),
    stick = useRef(true),
    scroll = useRef(),
    locate = useRef(0),
    lastSignal = useRef(0),
    draftId = useRef(null);
  const [ppl, users] = useMemo(() => {
    const online = new Set(data?.online);
    const people = (data?.users || []).map((u) => ({
      ...u,
      online: online.has(String(u.id)),
    }));
    return [people, Object.fromEntries(people.map((u) => [u.id, u]))];
  }, [data?.users, data?.online]);
  const me = users[data?.me];
  const rooms = useMemo(
    () =>
      (data?.rooms || []).map((r) => {
        const members = Object.keys(r.members)
          .map((id) => users[id])
          .filter(Boolean);
        const peer =
          r.kind === "direct" ? members.find((u) => u.id !== me.id) : null;
        return { ...r, people: members, peer, name: peer?.name || r.title };
      }),
    [data?.rooms, users, me],
  );
  const room = rooms.find((r) => r.id === current),
    unread = rooms.reduce((s, r) => s + (r.muted ? 0 : r.unread), 0);
  const matches = (text, v = q) =>
    text?.toLowerCase().includes(v.trim().toLowerCase());
  const filtered = rooms.filter(
    (r) =>
      (filter === "全部" ||
        (filter === "未读" ? r.unread : r.kind === "group")) &&
      matches(r.name),
  );
  function go(id, target = 0) {
    if (busy) return;
    if (id !== current) {
      quote(null);
      select(null);
    }
    if (id !== current || anchor || target) {
      pop(null);
      locate.current = target;
      scroll.current = null;
      stick.current = !target;
      jump(false);
      choose(id, target);
    }
    setMode("chats");
    setMobile(true);
    if (id === current && !target && !anchor && list.length)
      action("seen", { room: id, id: list.at(-1).id }).catch(() => {});
    if (innerWidth < 1280) details(false);
    show(null);
    search("");
    setFilter("全部");
  }
  async function run(fn) {
    try {
      return await fn();
    } catch (e) {
      tip(e.message);
      return null;
    }
  }
  async function change(op, m, params = {}) {
    const target = m?.room || current;
    const ok = await run(() =>
      action(op, { room: target, id: m?.id, ...params }),
    );
    if (ok) {
      pop(null);
      if (["pin", "mute", "notice", "profile"].includes(op))
        chat.refresh().catch(() => {});
      if (op === "edit" || op === "remove") chat.refreshSoon();
      if (["edit", "remove", "star", "react"].includes(op))
        chat.updated(target, m.id);
      if (op === "star") tip(params.value ? "已加入收藏" : "已取消收藏");
    }
    return ok;
  }
  async function create(ids, op = "direct") {
    const result = await run(() => action(op, { users: ids, text: groupName }));
    if (result) {
      await chat.refresh();
      go(result.room);
    }
  }
  function openCreate() {
    nameGroup("");
    pick([]);
    look("");
    show("create");
  }
  function settings() {
    updateProfile({ ...me });
    show("profile");
  }
  function insert(text) {
    const el = input.current,
      i = el.selectionStart;
    setDraft(draft.slice(0, i) + text + draft.slice(el.selectionEnd));
    pop(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(i + text.length, i + text.length);
    });
  }
  function setDraft(s) {
    write(s);
    draftId.current = null;
    if (me && current) {
      let key = "draft" + me.id + "-" + current;
      if (s) localStorage[key] = s;
      else delete localStorage[key];
    }
  }
  function attachFile(f) {
    if (!f) return;
    if (!f.size || f.size > 10485760) {
      tip("文件大小应在 1 字节到 10 MB 之间");
      return;
    }
    select(f);
    draftId.current = null;
    pop(null);
    input.current.focus();
  }
  useEffect(() => {
    if (!current) return;
    let alive = true;
    const anchor = () => {
      if (alive && stick.current) toEnd();
    };
    document.fonts.ready.then(anchor);
    const t = setTimeout(anchor, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [current, mobile, list.length]);
  function toEnd() {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
    jump(false);
    stick.current = true;
  }
  async function sendEffect(effect) {
    pop(null);
    if (busy) return;
    setBusy(true);
    try {
      const client = Array.from(
        crypto.getRandomValues(new Uint32Array(4)),
      ).join("-");
      const m = await api("send", { room: current, client, effect });
      if (!m.duplicate) {
        chat.receive(m);
        window.dispatchEvent(new CustomEvent("lumen:effect", { detail: m }));
      }
      if (anchor) choose(current);
      stick.current = true;
      requestAnimationFrame(toEnd);
    } catch (e) {
      tip(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    if (busy || (!draft.trim() && !pending)) return;
    setBusy(true);
    pop(null);
    const edit = context?.edit;
    try {
      if (edit) {
        if (!(await change("edit", context, { text: draft }))) return;
      } else {
        const client =
          draftId.current ||
          Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
        draftId.current = client;
        let b = { room: current, client, reply: context?.id || 0 };
        if (pending) {
          let form = new FormData();
          Object.entries(b).forEach(([k, v]) => form.set(k, v));
          form.set("file", pending);
          b = form;
        } else b.body = draft;
        const m = await api("send", b);
        if (!m.duplicate) {
          chat.receive(m);
          if (effects) burst(document.querySelector(".send"), "");
        } else chat.latest(current);
        if (anchor) choose(current);
        stick.current = true;
      }
      if (!pending || edit) setDraft("");
      draftId.current = null;
      select(null);
      quote(null);
      requestAnimationFrame(() => {
        if (!edit) toEnd();
        input.current?.focus();
      });
    } catch (e) {
      tip(e.message + "，请重试");
    } finally {
      setBusy(false);
    }
  }
  function startReply(m, edit = false) {
    pop(null);
    select(null);
    quote({ ...m, edit });
    if (edit) setDraft(m.body);
    input.current?.focus();
  }
  async function copy(m) {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(m.body);
      else {
        let el = document.createElement("textarea");
        el.value = m.body;
        document.body.append(el);
        el.select();
        let ok = document.execCommand("copy");
        el.remove();
        if (!ok) throw Error();
      }
      tip("已复制");
    } catch {
      tip("请选中文字后复制");
    }
    pop(null);
  }
  function mainTab(key) {
    setMode(key);
    search("");
    setMobile(false);
    setFilter("全部");
    pop(null);
  }
  function close() {
    show(null);
    pop(null);
  }
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "";
    localStorage.lumenTheme = dark ? "night" : "day";
  }, [dark]);
  useEffect(() => {
    document.title = (unread ? "(" + unread + ") " : "") + "微光 · Lumen IM";
  }, [unread]);
  useEffect(() => {
    const listener = (e) => {
      if (e.key === "Escape") {
        if (document.querySelector(".call-stage")) return;
        setDial(false);
        close();
        if (!panel && innerWidth < 1280) details(false);
      }
      if (e.ctrlKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        mainTab("chats");
        requestAnimationFrame(() =>
          document.querySelector(".side input")?.focus(),
        );
      }
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [panel]);
  useEffect(() => {
    if (!me || !current) return;
    write(localStorage["draft" + me.id + "-" + current] || "");
    draftId.current = null;
  }, [current, me?.id]);
  useEffect(() => {
    const update = ({ detail: m }) => {
      show((p) => {
        if (p?.preview?.id === m.id) return { preview: m };
        if (p?.image?.id === m.id && m.kind === "removed") return null;
        return p;
      });
      quote((c) => {
        if (c?.id !== m.id) return c;
        if (m.kind === "removed") return null;
        return { ...m, edit: c.edit };
      });
    };
    window.addEventListener("lumen:message", update);
    return () => window.removeEventListener("lumen:message", update);
  }, []);
  useLayoutEffect(() => {
    const el = feed.current;
    if (!el) return;
    if (anchor && locate.current === anchor) {
      const target = document.getElementById("m" + anchor);
      if (target) {
        target.scrollIntoView({ block: "center" });
        locate.current = 0;
      }
      return;
    }
    if (scroll.current) {
      el.scrollTop = el.scrollHeight - scroll.current;
      scroll.current = null;
      return;
    }
    if (anchor) return;
    if (stick.current) {
      toEnd();
      requestAnimationFrame(() => {
        if (stick.current) toEnd();
      });
    } else jump(true);
  }, [list.at(-1)?.id, list[0]?.id, current, mobile, anchor]);
  if (data === null)
    return (
      <div className="login">
        <div className="splash">
          <img src="/logo.svg" />
          {status}
        </div>
      </div>
    );
  if (data === false || panel === "login" || panel === "register")
    return <Login initial={panel} back={data ? close : null} />;
  const personName = (id) => users[id]?.name || "成员";
  const modalSearch = () => {
    query("");
    show("history");
  };
  const react = async (m, v, el) => {
    const value = !m.reactions?.[v]?.includes(me.id);
    const pos = el.getBoundingClientRect();
    if ((await change("react", m, { emoji: v, value })) && value && effects)
      burst(pos, v);
  };
  const rows =
    mode === "users"
      ? ppl.filter((u) => u.id !== me.id && matches(u.name + " " + u.handle))
      : [];
  const statusText = chat.typing
    ? personName(chat.typing) + " 正在输入…"
    : room?.peer
      ? room.peer.online
        ? "在线"
        : "离线"
      : room?.people.length + " 位成员";
  const profilePic = (u, size = 40) => (
    <Face size={size} u={u} online={u.online} />
  );
  const attachment = (m) => (
    <a
      href={"/api/file/" + m.id + "?download"}
      download={m.body}
      key={m.id}
      className="attachment"
    >
      <IconFile m={m} />
      <span className="col">
        <b>{m.body}</b>
        <small>{fmt(m.bytes)}</small>
      </span>
      <Download size={16} />
    </a>
  );
  function result(m) {
    const r = rooms.find((r) => r.id === m.room);
    return (
      <div className="result" key={m.id}>
        <button className="hit" onClick={() => show({ preview: m })}>
          {m.kind === "image" ? (
            <img src={"/api/file/" + m.id} />
          ) : m.kind === "file" ? (
            <IconFile m={m} />
          ) : (
            <Face u={users[m.sender]} />
          )}
          <div className="col">
            <b>{preview(m.kind, m.body)}</b>
            <small>
              {r?.name} · {time(m.at, true)}
            </small>
          </div>
        </button>
        {mode === "stars" && !panel ? (
          <Icon
            icon={Star}
            onClick={() => change("star", m, { value: false })}
            title="取消收藏"
            className="gold"
            size={16}
          />
        ) : m.bytes > 0 && m.kind !== "removed" ? (
          <a href={"/api/file/" + m.id + "?download"} download={m.body}>
            <Download size={16} />
          </a>
        ) : null}
      </div>
    );
  }
  const sideList = (
    <div className="entries">
      {mode === "chats" &&
        filtered.map((r) => (
          <button
            key={r.id}
            className={"entry " + (r.id === current ? "selected" : "")}
            onClick={() => go(r.id)}
          >
            <RoomIcon r={r} />
            <span className="col">
              <span className="row">
                <b>{r.name}</b>
                {r.pinned && <Pin className="pinned" size={13} />}
                <time>{time(r.at, true)}</time>
              </span>
              <span className="row">
                <small>
                  {r.kind === "group" && r.sender && r.lastkind !== "removed"
                    ? (r.sender === me.id ? "我" : personName(r.sender)) + "："
                    : ""}
                  {preview(r.lastkind, r.body)}
                </small>
                {r.muted ? (
                  <BellOff size={15} />
                ) : (
                  r.unread > 0 && <em>{r.unread > 99 ? "99+" : r.unread}</em>
                )}
              </span>
            </span>
          </button>
        ))}
      {mode === "chats" && !filtered.length && !searching && (
        <Empty>
          {filter === "未读" ? "消息都读完啦" : "暂无会话，点击 + 发起聊天"}
        </Empty>
      )}
      {mode === "users" &&
        rows.map((u) => (
          <button className="entry" key={u.id} onClick={() => create([u.id])}>
            {profilePic(u, 44)}
            <div className="col">
              <b>{u.name}</b>
              <small>@{u.handle}</small>
            </div>
            <MessageCircle size={17} />
          </button>
        ))}
      {mode === "users" && !rows.length && <Empty>没有匹配的联系人</Empty>}
      {searching && <h4>消息记录</h4>}
      {inSidebar && sidebar.rows.map(result)}
      {inSidebar && (
        <ResultsFooter results={sidebar}>
          {q.trim() ? "没有匹配的消息" : "这里还没有" + modeTitles[mode]}
        </ResultsFooter>
      )}
    </div>
  );
  function renderMessage(m, i) {
    const prev = list[i - 1],
      same =
        prev &&
        prev.sender === m.sender &&
        new Date(m.at) - new Date(prev.at) < 90000 &&
        dateKey(prev.at) === dateKey(m.at);
    const own = m.sender === me.id,
      del = m.kind === "removed";
    const read = room.people.filter(
      (u) => u.id !== me.id && room.members[u.id] >= m.id,
    );
    const msgMenu = popup?.id === m.id;
    function menu(e) {
      if (msgMenu) {
        pop(null);
        return;
      }
      const rect = feed.current.getBoundingClientRect();
      const pos = e.currentTarget.getBoundingClientRect();
      const left = Math.min(
        rect.right - 230,
        Math.max(rect.left + 6, own ? pos.left - 180 : pos.left),
      );
      const top = Math.max(
        rect.top + 5,
        Math.min(pos.bottom + 4, rect.bottom - 242),
      );
      pop({ ...m, position: { top, left } });
    }
    return (
      <React.Fragment key={m.id}>
        {(!prev || dateKey(prev.at) !== dateKey(m.at)) && (
          <div className="date">
            <span>
              {dateKey(m.at) === dateKey(new Date())
                ? "今天"
                : time(m.at, true)}
            </span>
          </div>
        )}
        {del ? (
          <div
            id={"m" + m.id}
            className={"date" + (anchor === m.id ? " located" : "")}
          >
            {own ? "你" : personName(m.sender)}撤回了一条消息
          </div>
        ) : (
          <div
            id={"m" + m.id}
            className={
              "message " +
              (own ? "own " : "") +
              (same ? "same " : "") +
              (anchor === m.id ? "located " : "") +
              (msgMenu ? "open" : "")
            }
          >
            <span className="slot">
              {!same && <Face u={users[m.sender]} size={36} />}
            </span>
            <div className="bubble-col">
              {!same && (
                <div className="meta">
                  {!own && <b>{personName(m.sender)}</b>}
                  <time>{time(m.at)}</time>
                  {own && (
                    <span
                      title={
                        read.length
                          ? "已读 · " + read.map((u) => u.name).join("、")
                          : "已发送"
                      }
                    >
                      {read.length ? (
                        <CheckCheck size={16} />
                      ) : (
                        <Check size={15} />
                      )}
                    </span>
                  )}
                </div>
              )}
              <div className="bubble-row">
                <div
                  className={"bubble " + m.kind}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    menu(e);
                  }}
                >
                  {m.reply && (
                    <button
                      className="quote"
                      title="定位引用消息"
                      onClick={() => go(m.room, m.reply.id)}
                    >
                      {personName(m.reply.sender)} ·{" "}
                      {preview(m.reply.kind, m.reply.body)}
                    </button>
                  )}
                  {m.kind === "effect" ? (
                    <EffectCard message={m} />
                  ) : m.kind === "image" ? (
                    <button
                      className="chat-photo"
                      onClick={() => show({ image: m })}
                    >
                      <img
                        src={"/api/file/" + m.id}
                        alt={m.body}
                        onLoad={() => stick.current && toEnd()}
                      />
                    </button>
                  ) : m.kind === "file" ? (
                    attachment(m)
                  ) : (
                    <>
                      {m.body}
                      {m.edited && <small> · 已编辑</small>}
                    </>
                  )}
                </div>
                <div className="tools">
                  <Icon icon={Smile} title="回应" onClick={menu} size={16} />
                  <Icon
                    icon={Reply}
                    title="引用"
                    onClick={() => startReply(m)}
                    size={16}
                  />
                  <Icon
                    icon={MoreHorizontal}
                    title="更多操作"
                    onClick={menu}
                    size={17}
                  />
                </div>
              </div>
              {m.reactions && (
                <div className="reactions">
                  {Object.entries(m.reactions).map(([v, ids]) => (
                    <button
                      title={ids.map(personName).join("、")}
                      key={v}
                      onClick={(e) => react(m, v, e.currentTarget)}
                      className={ids.includes(me.id) ? "picked" : ""}
                    >
                      {v} {ids.length}
                    </button>
                  ))}
                </div>
              )}
              {msgMenu && (
                <div
                  className="msgpop pop"
                  style={popup.position}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="quick">
                    {emoji.slice(0, 6).map((v) => (
                      <button
                        key={v}
                        onClick={(e) => react(m, v, e.currentTarget)}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => startReply(m)}>
                    <Reply />
                    引用回复
                  </button>
                  <button
                    onClick={() => change("star", m, { value: !m.starred })}
                  >
                    <Star />
                    {m.starred ? "取消收藏" : "收藏消息"}
                  </button>
                  {m.kind === "text" && (
                    <button onClick={() => copy(m)}>
                      <Copy />
                      复制文字
                    </button>
                  )}
                  {own && m.kind === "text" && (
                    <button onClick={() => startReply(m, true)}>
                      <Pencil />
                      编辑消息
                    </button>
                  )}
                  {own && (
                    <button
                      className="error"
                      onClick={() => {
                        pop(null);
                        show({ remove: m });
                      }}
                    >
                      <Trash2 />
                      撤回消息
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </React.Fragment>
    );
  }
  const navigation = (
    <nav>
      <button
        className="brand"
        title="微光 · Lumen IM"
        onClick={() => mainTab("chats")}
      >
        <img src="/logo.svg" />
      </button>
      {[
        [MessageCircle, "chats"],
        [UsersRound, "users"],
        [Star, "stars"],
        [FolderClosed, "files"],
      ].map(([icon, key]) => (
        <Icon
          icon={icon}
          key={key}
          title={modeTitles[key]}
          active={mode === key}
          size={23}
          onClick={() => mainTab(key)}
        >
          {key === "chats" && unread > 0 && <i className="reddot" />}
        </Icon>
      ))}
      <Icon
        icon={Orbit}
        title="微光 AI"
        size={23}
        onClick={() => show("assistant")}
      />
      <Icon
        icon={Activity}
        title="实时监控"
        size={23}
        onClick={() => show("monitor")}
      />
      <div className="spacer" />
      <Icon
        icon={dark ? Sun : Moon}
        size={21}
        title={dark ? "浅色模式" : "深色模式"}
        onClick={() => setDark(!dark)}
      />
      <Icon icon={Settings} size={22} title="设置" onClick={settings} />
      <button
        className="myface"
        aria-label="个人资料"
        title={me.name + " · " + (me.demo ? "体验账号" : me.handle)}
        onClick={settings}
      >
        <Face u={me} size={39} online={status === "在线"} />
      </button>
    </nav>
  );
  const info = room && detail && (
    <aside className="info">
      <header className="row">
        <h3>{room.peer ? "联系人信息" : "群聊信息"}</h3>
        <Icon title="收起" icon={X} onClick={() => details(false)} />
      </header>
      <div className="info-scroll">
        {room.peer ? (
          <section className="contact">
            {profilePic(room.peer, 72)}
            <h2>{room.name}</h2>
            <small>@{room.peer.handle}</small>
          </section>
        ) : (
          <>
            <section>
              <div className="row">
                <h4>
                  群成员 <small>{room.people.length}</small>
                </h4>
                <UsersRound size={17} />
              </div>
              <div className="people">
                {room.people.map((u) => (
                  <button
                    key={u.id}
                    onClick={() =>
                      u.id === me.id ? settings() : show({ person: u })
                    }
                  >
                    {profilePic(u, 40)}
                    <small>{u.name}</small>
                  </button>
                ))}
              </div>
            </section>
            <section>
              <div className="row">
                <h4>群公告</h4>
                {room.owner === me.id ? (
                  <Icon
                    size={16}
                    title="编辑公告"
                    icon={SquarePen}
                    onClick={() => {
                      setNotice(room.notice);
                      show("notice");
                    }}
                  />
                ) : (
                  <Megaphone size={17} />
                )}
              </div>
              <p>{room.notice || "暂无公告"}</p>
            </section>
          </>
        )}
        <section className="resources">
          <div className="row">
            <h4>
              共享文件{" "}
              <small>
                {resources.length}
                {files.more ? "+" : ""}
              </small>
            </h4>
            <Icon
              size={17}
              title="共享文件"
              icon={ChevronRight}
              onClick={() => show("shared")}
            />
          </div>
          {resources.length ? (
            resources.slice(0, 3).map(attachment)
          ) : files.error || files.busy ? (
            <ResultsFooter results={files} />
          ) : (
            <p>暂无文件</p>
          )}
        </section>
        <section className="prefs">
          {[
            ["pin", "置顶聊天", room.pinned, Pin],
            ["mute", "消息免打扰", room.muted, BellOff],
          ].map(([op, label, v, Tag]) => (
            <button key={op} onClick={() => change(op, null, { value: !v })}>
              <Tag size={17} />
              {label}
              <span
                role="switch"
                aria-checked={v}
                aria-label={label}
                className={"switch " + (v ? "on" : "")}
              />
            </button>
          ))}
        </section>
      </div>
    </aside>
  );
  const composer = room && (
    <div className="compose-wrap">
      {anchor ? (
        <button className="down return-live" onClick={() => go(current)}>
          <ArrowDown size={16} />
          回到最新消息
        </button>
      ) : (
        bottom && (
          <Icon
            icon={ArrowDown}
            title="最新消息"
            className="down"
            onClick={toEnd}
          />
        )
      )}
      <div
        className="composer"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          attachFile(e.dataTransfer.files[0]);
        }}
      >
        {(context || pending) && (
          <div className="context">
            {pending ? <Paperclip size={16} /> : <Reply size={16} />}
            <span>
              {pending
                ? pending.name + " · " + fmt(pending.size)
                : context.edit
                  ? "编辑消息"
                  : personName(context.sender) +
                    "：" +
                    preview(context.kind, context.body)}
            </span>
            <Icon
              title="取消"
              icon={X}
              size={16}
              onClick={() => {
                if (context?.edit) setDraft("");
                quote(null);
                select(null);
              }}
            />
          </div>
        )}
        <div className="toolbar">
          <Icon
            icon={Smile}
            title="表情"
            onClick={() => pop(popup === "emoji" ? null : "emoji")}
          />
          <Icon
            icon={ImageIcon}
            title="图片"
            disabled={context?.edit}
            onClick={() => imageInput.current.click()}
          />
          <Icon
            icon={Paperclip}
            title="文件附件"
            disabled={context?.edit}
            onClick={() => fileInput.current.click()}
          />
          {!room.peer && (
            <Icon
              icon={AtSign}
              title="提及成员"
              onClick={() => pop(popup === "at" ? null : "at")}
            />
          )}
          <input
            hidden
            type="file"
            accept="image/*"
            ref={imageInput}
            onChange={(e) => {
              attachFile(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <input
            hidden
            type="file"
            ref={fileInput}
            onChange={(e) => {
              attachFile(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <Icon
            icon={PartyPopper}
            title="发送特效"
            active={popup === "effects"}
            disabled={busy || !!context?.edit}
            onClick={() => pop(popup === "effects" ? null : "effects")}
          />
          <button
            className="ask-ai"
            aria-label="AI 助手"
            title="AI 助手"
            onClick={() => {
              pop(null);
              show("assistant");
            }}
          >
            <Orbit size={17} />
            AI
          </button>
          <span className="spacer" />
          <Icon icon={History} title="聊天记录" onClick={modalSearch} />
        </div>
        {popup === "effects" && (
          <div className="pop effects-menu">
            {presets.map(([key, label, Symbol]) => (
              <button
                key={key}
                className={"fx-" + key}
                onClick={() => sendEffect(key)}
              >
                <Symbol size={26} />
                {label}
              </button>
            ))}
          </div>
        )}
        <textarea
          disabled={busy || !!pending}
          aria-label="输入消息"
          autoComplete="off"
          rows="2"
          ref={input}
          value={draft}
          maxLength={4000}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              attachFile(e.clipboardData.files[0]);
            }
          }}
          placeholder={
            pending
              ? "确认后发送文件"
              : innerWidth < 740
                ? "输入消息…"
                : "输入消息，Enter 发送，Shift + Enter 换行"
          }
          onChange={(e) => {
            setDraft(e.target.value);
            if (Date.now() - lastSignal.current > 1300) {
              chat.signal();
              lastSignal.current = Date.now();
            }
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button
          disabled={busy || (!pending && !draft.trim())}
          className="primary send"
          onClick={send}
        >
          {context?.edit ? "保存" : busy ? "发送中" : "发送"}
          <Send size={16} />
        </button>
        {popup === "emoji" && (
          <div className="pop emojis">
            {emoji.map((e) => (
              <button key={e} onClick={() => insert(e)}>
                {e}
              </button>
            ))}
          </div>
        )}
        {popup === "at" && (
          <div className="pop mentions">
            {room.people
              .filter((u) => u.id !== me.id)
              .map((u) => (
                <button key={u.id} onClick={() => insert("@" + u.name + " ")}>
                  <Face u={u} size={24} />
                  {u.name}
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
  return (
    <main
      className={mobile ? "mobile-open" : ""}
      data-motion={effects ? "on" : "off"}
      onClick={(e) => {
        if (!e.target.closest("button,.pop")) pop(null);
      }}
    >
      {navigation}
      <aside className="side">
        <header className="row">
          <h1>{modeTitles[mode]}</h1>
          <span className="spacer" />
          {me.demo && (
            <button
              className="demo-button"
              onClick={settings}
              title="共享体验账号，点击登录或注册"
            >
              体验账号
              <ChevronDown size={13} />
            </button>
          )}
          <Icon
            title="发起聊天"
            className="new"
            icon={Plus}
            size={22}
            onClick={openCreate}
          />
        </header>
        <SearchBox
          value={q}
          onChange={search}
          placeholder={
            mode === "chats" ? "搜索会话、消息" : "搜索" + modeTitles[mode]
          }
        />
        {mode === "chats" ? (
          <div className="filters">
            {["全部", "未读", "群聊"].map((x) => (
              <button
                key={x}
                className={filter === x ? "on" : ""}
                onClick={() => setFilter(x)}
              >
                {x}
                {x === "未读" && unread > 0 && <span>{unread}</span>}
              </button>
            ))}
            <span className="spacer" />
            <Icon
              title="全部标为已读"
              icon={CheckCheck}
              size={18}
              onClick={async () => {
                await run(() =>
                  Promise.all(
                    rooms
                      .filter((r) => r.unread)
                      .map((r) => action("seen", { room: r.id, id: r.last })),
                  ),
                );
                chat.refresh();
                tip("全部已读");
              }}
            />
          </div>
        ) : (
          <h4>
            {mode === "users"
              ? me.demo
                ? "体验联系人"
                : "通讯录"
              : "最近添加"}
          </h4>
        )}
        {sideList}
      </aside>
      <article>
        <Landscape />
        {room ? (
          <>
            <header className="chat-head">
              <Icon
                icon={ArrowLeft}
                title="返回会话"
                className="back"
                onClick={() => setMobile(false)}
              />
              <RoomIcon r={room} size={43} />
              <button onClick={() => details(!detail)} className="title col">
                <h2>{room.name}</h2>
                <small>
                  {status !== "在线" ? (
                    <>
                      <WifiOff size={13} />
                      {status}
                    </>
                  ) : (
                    <>
                      {!room.peer && <UsersRound size={14} />} {statusText}
                    </>
                  )}
                </small>
              </button>
              <div className="spacer" />
              <Icon
                icon={Video}
                size={22}
                title="视频通话"
                onClick={() => {
                  pop(null);
                  setDial(true);
                }}
              />
              <Icon
                title={effects ? "关闭特效" : "开启特效"}
                icon={Sparkles}
                className="magic"
                active={effects}
                onClick={(e) => {
                  if (!effects) burst(e.currentTarget, "");
                  localStorage.lumenMotion = effects ? "off" : "on";
                  setEffects(!effects);
                }}
              />
              <Icon
                title="搜索聊天记录"
                icon={Search}
                size={21}
                onClick={modalSearch}
              />
              <Icon
                title={detail ? "隐藏详情" : "会话详情"}
                icon={PanelRight}
                size={21}
                active={detail}
                onClick={() => details(!detail)}
              />
              <Icon
                title="会话选项"
                icon={MoreHorizontal}
                size={24}
                onClick={() => pop(popup === "options" ? null : "options")}
              />
              {popup === "options" && (
                <div className="pop options">
                  <button
                    onClick={() => change("pin", null, { value: !room.pinned })}
                  >
                    <Pin />
                    {room.pinned ? "取消置顶" : "置顶聊天"}
                  </button>
                  <button
                    onClick={() => change("mute", null, { value: !room.muted })}
                  >
                    <BellOff />
                    {room.muted ? "开启提醒" : "消息免打扰"}
                  </button>
                  <button
                    onClick={() => {
                      pop(null);
                      details(true);
                    }}
                  >
                    <PanelRight />
                    会话详情
                  </button>
                </div>
              )}
            </header>
            <div
              className="feed"
              ref={feed}
              onWheel={() => {
                stick.current = false;
              }}
              onTouchMove={() => {
                stick.current = false;
              }}
              onScroll={(e) => {
                let el = e.currentTarget;
                if (popup?.position) pop(null);
                if (anchor) return;
                stick.current =
                  el.scrollHeight - el.scrollTop - el.clientHeight < 12;
                jump(!stick.current);
              }}
            >
              {more && (
                <button
                  className="earlier"
                  disabled={paging}
                  onClick={() =>
                    older(() => {
                      const el = feed.current;
                      if (el) scroll.current = el.scrollHeight - el.scrollTop;
                    })
                  }
                >
                  加载更早的消息
                </button>
              )}
              {list.map(renderMessage)}
              {anchor && list.length > 0 && list.at(-1).id < room.last && (
                <button
                  className="earlier"
                  disabled={paging}
                  onClick={chat.newer}
                >
                  加载更新的消息
                </button>
              )}
              {chat.historyError ? (
                <button className="earlier" onClick={chat.retryHistory}>
                  {chat.historyError}，点击重试
                </button>
              ) : (
                !list.length && (
                  <Empty>{paging ? "正在加载…" : "发送第一条消息吧"}</Empty>
                )
              )}
            </div>
            {composer}
          </>
        ) : (
          <div className="welcome">
            <img width="64" src="/logo.svg" />
            <h2>欢迎使用微光</h2>
            <button className="primary" onClick={openCreate}>
              <Plus size={17} />
              发起聊天
            </button>
          </div>
        )}
      </article>
      {info && <div className="dimmer" onClick={() => details(false)} />}
      {info}
      {panel === "create" && (
        <Modal title="发起聊天" close={close}>
          <SearchBox
            value={searchPeople}
            onChange={look}
            autoFocus
            placeholder="按昵称或账号查找"
          />
          {picked.length > 1 && (
            <label className="field">
              群名称
              <input
                value={groupName}
                maxLength={36}
                placeholder="给群聊起个名字"
                onChange={(e) => nameGroup(e.target.value)}
              />
            </label>
          )}
          <div className="chooser">
            {ppl
              .filter(
                (u) =>
                  u.id !== me.id &&
                  matches(u.name + " " + u.handle, searchPeople),
              )
              .map((u) => (
                <button
                  key={u.id}
                  onClick={() =>
                    pick(
                      picked.includes(u.id)
                        ? picked.filter((x) => x !== u.id)
                        : [...picked, u.id],
                    )
                  }
                >
                  {profilePic(u, 36)}
                  <div className="col">
                    <b>{u.name}</b>
                    <small>@{u.handle}</small>
                  </div>
                  <i className={picked.includes(u.id) ? "ticked" : ""}>
                    {picked.includes(u.id) && <Check size={15} />}
                  </i>
                </button>
              ))}
            {ppl.length < 2 && <Empty>等待其他用户注册后发起聊天</Empty>}
          </div>
          <button
            disabled={
              !picked.length || (picked.length > 1 && !groupName.trim())
            }
            className="primary"
            onClick={() =>
              create(picked, picked.length > 1 ? "group" : "direct")
            }
          >
            {picked.length > 1
              ? "创建群聊 · " + (picked.length + 1) + " 人"
              : "开始聊天"}
          </button>
        </Modal>
      )}
      {panel === "profile" && (
        <Modal title="个人设置" close={close}>
          <div className="profile">
            {profilePic(me, 55)}
            <div className="col">
              <h3>{me.name}</h3>
              <small>
                @{me.handle} · {status}
              </small>
            </div>
          </div>
          {me.demo ? (
            <>
              <p className="note">
                当前为共享体验账号，消息对使用相同身份的人可见。请注册独立账号后再发送私人内容。
              </p>
              <h4>切换体验身份</h4>
              <div className="people demo">
                {ppl
                  .filter((u) => u.id !== me.id)
                  .map((u) => (
                    <button
                      key={u.id}
                      onClick={() => run(() => sign({ op: "demo", id: u.id }))}
                    >
                      <Face u={u} size={40} />
                      <small>{u.name}</small>
                    </button>
                  ))}
              </div>
              <div className="actions">
                <button onClick={() => show("login")}>账号登录</button>
                <button className="primary" onClick={() => show("register")}>
                  注册新账号
                </button>
              </div>
            </>
          ) : (
            <>
              <label className="field">
                昵称
                <input
                  maxLength={16}
                  value={profile.name}
                  onChange={(e) =>
                    updateProfile({ ...profile, name: e.target.value })
                  }
                />
              </label>
              <Avatars
                value={profile.avatar}
                onChange={(avatar) => updateProfile({ ...profile, avatar })}
              />
              <button
                className="primary"
                onClick={async () => {
                  if (
                    await change("profile", null, {
                      text: profile.name,
                      avatar: profile.avatar,
                    })
                  )
                    close();
                }}
              >
                保存资料
              </button>
            </>
          )}
          <button
            className="logout"
            onClick={() => run(() => sign({ op: "logout" }))}
          >
            <LogOut size={16} />
            退出登录
          </button>
        </Modal>
      )}
      {panel?.person && (
        <Modal title="联系人" close={close}>
          <div className="contact">
            {profilePic(panel.person, 72)}
            <h2>{panel.person.name}</h2>
            <small>@{panel.person.handle}</small>
          </div>
          <button className="primary" onClick={() => create([panel.person.id])}>
            发消息
          </button>
        </Modal>
      )}
      {panel === "history" && (
        <Modal title="聊天记录" close={close}>
          <SearchBox
            value={find}
            onChange={query}
            autoFocus
            placeholder={"搜索「" + room.name + "」的消息"}
          />
          <div className="results">
            {history.rows.map(result)}
            <ResultsFooter results={history}>没有匹配的聊天记录</ResultsFooter>
          </div>
        </Modal>
      )}
      {panel === "shared" && (
        <Modal title="共享文件" close={close}>
          <div className="results">
            {resources.map(attachment)}
            <ResultsFooter results={files}>暂无文件</ResultsFooter>
          </div>
        </Modal>
      )}
      {panel?.preview && (
        <Modal
          title={
            personName(panel.preview.sender) +
            " · " +
            time(panel.preview.at, true)
          }
          close={close}
        >
          <div className="preview">
            {panel.preview.kind === "image" ? (
              <img src={"/api/file/" + panel.preview.id} />
            ) : panel.preview.kind === "file" ? (
              attachment(panel.preview)
            ) : (
              preview(panel.preview.kind, panel.preview.body)
            )}
          </div>
          <button
            className="primary"
            onClick={() => go(panel.preview.room, panel.preview.id)}
          >
            定位到原消息
          </button>
        </Modal>
      )}
      {panel?.image && (
        <div className="veil full" onClick={close}>
          <img
            src={"/api/file/" + panel.image.id}
            alt={panel.image.body}
            onClick={(e) => e.stopPropagation()}
          />
          <Icon title="关闭" className="corner" icon={X} onClick={close} />
          <a
            href={"/api/file/" + panel.image.id + "?download"}
            download={panel.image.body}
          >
            <Download size={18} />
            下载原图
          </a>
        </div>
      )}
      {panel === "notice" && (
        <Modal title="编辑群公告" close={close}>
          <textarea
            maxLength={500}
            value={notice}
            onChange={(e) => setNotice(e.target.value)}
          />
          <button
            className="primary"
            onClick={async () => {
              if (await change("notice", null, { text: notice })) close();
            }}
          >
            发布公告
          </button>
        </Modal>
      )}
      {panel?.remove && (
        <Modal title="撤回消息" close={close}>
          <p>撤回后，所有成员都将无法查看这条消息。</p>
          <div className="actions">
            <button onClick={close}>取消</button>
            <button
              className="danger"
              onClick={async () => {
                if (await change("remove", panel.remove)) close();
              }}
            >
              确认撤回
            </button>
          </div>
        </Modal>
      )}
      {panel === "assistant" && (
        <Assistant
          room={room}
          draft={draft}
          onClose={close}
          onInsert={(answer) => {
            const next = draft ? draft + "\n" + answer : answer;
            if (next.length > 4000) {
              tip("草稿过长，请先精简");
              return;
            }
            setDraft(next);
            close();
            setMobile(true);
            requestAnimationFrame(() => input.current?.focus());
          }}
        />
      )}
      {panel === "monitor" && <Monitor onClose={close} />}
      <EffectLayer room={current} enabled={effects} />
      <VideoCalls
        open={dial}
        onClose={() => setDial(false)}
        room={room}
        me={me}
        users={users}
        link={chat.link}
        Face={Face}
        tip={tip}
      />
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")).render(<App />);
