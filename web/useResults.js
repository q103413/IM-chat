import { useEffect, useRef, useState } from "react";
import { historyOf, pageSize, replaceMessage } from "./api";

const empty = { rows: [], busy: false, more: false, error: "" };

// The cursor belongs to the last server page. Removing a favourite or
// receiving a new match must not change where the next page begins.
function updateResult(state, message, params) {
  if (params.room && message.room !== params.room) return state;
  const matches =
    (params.mode !== "files" || ["image", "file"].includes(message.kind)) &&
    (params.mode !== "stars" || message.starred) &&
    message.body.toLowerCase().includes(params.q.toLowerCase());
  let rows = replaceMessage(state.rows, message);
  if (!matches) {
    if (rows === state.rows) return state;
    rows = rows.filter((m) => m.id !== message.id);
  } else if (!state.more || message.id >= state.before) {
    if (!rows.some((m) => m.id === message.id))
      rows = [message, ...rows].sort((a, b) => b.id - a.id);
  }
  return rows === state.rows ? state : { ...state, rows };
}

export default function useResults(enabled, mode, room = 0, term = "") {
  const q = term.trim();
  const key = enabled ? JSON.stringify([mode, room, q]) : "";
  const [state, setState] = useState(empty);
  const [revision, setRevision] = useState(0);
  const next = useRef(null);

  useEffect(() => {
    if (!key) {
      setState(empty);
      return;
    }
    const params = { mode, room, q };
    const controller = new AbortController();
    const { signal } = controller;
    let before, changes;
    const onMessage = ({ detail }) => {
      if (changes) changes.push(detail);
      setState((s) => updateResult(s, detail, params));
    };
    async function load() {
      if (changes) return;
      changes = [];
      setState((s) => ({ ...s, busy: true, error: "" }));
      try {
        const page = await historyOf(
          before ? { ...params, before } : params,
          signal,
        );
        if (signal.aborted) return;
        const queued = changes;
        const cursor = page.at(-1)?.id;
        const append = Boolean(before);
        before = cursor;
        setState((s) => {
          let result = {
            key,
            busy: false,
            error: "",
            before: cursor,
            more: page.length === pageSize,
            rows: append ? [...s.rows, ...page] : page,
          };
          for (const m of queued) result = updateResult(result, m, params);
          return result;
        });
      } catch (e) {
        if (!signal.aborted)
          setState((s) => ({ ...s, busy: false, error: e.message }));
      } finally {
        changes = null;
      }
    }
    setState({ ...empty, key, busy: true });
    next.current = load;
    const timer = setTimeout(load, q ? 170 : 0);
    const resync = () => setRevision((v) => v + 1);
    window.addEventListener("lumen:message", onMessage);
    window.addEventListener("lumen:resync", resync);
    return () => {
      clearTimeout(timer);
      controller.abort();
      next.current = null;
      window.removeEventListener("lumen:message", onMessage);
      window.removeEventListener("lumen:resync", resync);
    };
  }, [key, mode, room, q, revision]);

  const result = state.key === key ? state : { ...empty, busy: enabled };
  return { ...result, load: () => next.current?.() };
}
