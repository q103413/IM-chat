import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Trash2,
  Send,
  ArrowDownLeft,
  AlignLeft,
  MessageSquareReply,
  Square,
  Orbit,
  Bot,
} from "lucide-react";
import { api } from "./api";

export default function Assistant({ room, draft, onInsert, onClose }) {
  const [log, setLog] = useState([]),
    [value, type] = useState(""),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [model, setModel] = useState(""),
    [confirm, ask] = useState(false);
  const scroll = useRef(),
    active = useRef();
  useEffect(() => {
    let alive = true;
    api("assistant")
      .then((d) => {
        if (!alive) return;
        setLog(d.history.reverse());
        if (d.enabled) setModel(d.model);
        else fail("本节点未配置模型，请从网关进入");
      })
      .catch((e) => fail(e.message));
    return () => {
      alive = false;
      active.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [log, error]);
  async function submit(op) {
    const text = value.trim();
    if (busy || !model || (op === "ask" && !text)) return;
    const controller = new AbortController();
    active.current = controller;
    fail("");
    ask(false);
    setBusy(true);
    const prompt =
      op === "ask"
        ? text
        : op === "summary"
          ? "总结最近聊天"
          : "帮我拟一条回复";
    let answer = "",
      done = false;
    if (op === "ask") type("");
    const update = () => setLog([...log, { prompt, answer }]);
    update();
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Lumen": "1" },
        body: JSON.stringify({
          op,
          text: op === "ask" ? text : "",
          room: room?.id,
        }),
        signal: controller.signal,
      });
      if (!response.ok)
        throw Error((await response.json()).error || "请求失败");
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buffer = "";
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        buffer += next.value;
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          const d = JSON.parse(line);
          if (d.error) throw Error(d.error);
          if (d.text) answer += d.text;
          if (d.done) done = true;
        }
        update();
      }
      if (!done) throw Error("连接中断，请重试");
    } catch (e) {
      setLog(log);
      if (op === "ask") type(text);
      fail(e.name === "AbortError" ? "已停止生成" : e.message);
    } finally {
      setBusy(false);
    }
  }
  async function clear() {
    try {
      await api("assistant", { op: "clear" });
      setLog([]);
      ask(false);
      fail("");
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <div
      className="veil assistant-layer"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside className="assistant" role="dialog" aria-label="微光 AI 助手">
        <header>
          <span className="orb">
            <Orbit />
          </span>
          <div>
            <h2>微光 AI</h2>
            <small>{model || "连接本地模型"}</small>
          </div>
          <button
            className="icon"
            title="清空助手记录"
            disabled={busy || !log.length}
            onClick={() => ask(!confirm)}
          >
            <Trash2 size={17} />
          </button>
          <button className="icon" title="关闭助手" onClick={onClose}>
            <X size={20} />
          </button>
        </header>
        {confirm && (
          <div className="ai-confirm">
            清空你的助手记录？<button onClick={() => ask(false)}>取消</button>
            <button className="error" onClick={clear}>
              清空
            </button>
          </div>
        )}
        <section ref={scroll} className="ai-log">
          {!log.length && (
            <div className="ai-intro">
              <div className="ai-planet">
                <Orbit size={52} />
              </div>
              <h2>今天想聊点什么？</h2>
              <p>可以问我问题，或让我帮你梳理聊天内容。回答只显示在这里。</p>
              {["帮我写一份露营装备清单", "给周末出游想三个群名"].map((s) => (
                <button key={s} disabled={!model} onClick={() => type(s)}>
                  {s}
                  <ArrowDownLeft size={16} />
                </button>
              ))}
            </div>
          )}
          {log.map((t, i) => (
            <div key={i} className="turn">
              <p>{t.prompt}</p>
              <div>
                <Bot size={19} />
                <section>
                  {t.answer || <span className="thinking">思考中…</span>}
                  {busy && i === log.length - 1 && t.answer && (
                    <i className="ai-caret" />
                  )}
                  {room && t.answer && (!busy || i !== log.length - 1) && (
                    <button onClick={() => onInsert(t.answer)}>
                      <ArrowDownLeft size={14} />
                      {draft ? "追加到草稿" : "放入输入框"}
                    </button>
                  )}
                </section>
              </div>
            </div>
          ))}
          {error && <p className="error">{error}</p>}
        </section>
        <footer>
          {room && (
            <>
              <small>以下操作会读取「{room.name}」最近 24 条文字</small>
              <div className="ai-actions">
                <button
                  disabled={!model || busy}
                  onClick={() => submit("summary")}
                >
                  <AlignLeft size={16} />
                  总结聊天
                </button>
                <button
                  disabled={!model || busy}
                  onClick={() => submit("reply")}
                >
                  <MessageSquareReply size={16} />
                  帮我回复
                </button>
              </div>
            </>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit("ask");
            }}
          >
            <textarea
              placeholder="向微光提问…"
              maxLength={600}
              value={value}
              onChange={(e) => type(e.target.value)}
              disabled={busy}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.nativeEvent.isComposing &&
                  !e.shiftKey
                ) {
                  e.preventDefault();
                  submit("ask");
                }
              }}
            />
            {busy ? (
              <button
                type="button"
                className="primary"
                aria-label="停止生成"
                onClick={() => active.current.abort()}
              >
                <Square size={16} />
              </button>
            ) : (
              <button
                type="submit"
                className="primary"
                disabled={!model || !value.trim()}
                aria-label="向助手发送"
              >
                <Send size={17} />
              </button>
            )}
          </form>
          <small>AI 生成的内容可能有误，请核实重要信息。</small>
        </footer>
      </aside>
    </div>
  );
}
