import { Session, token, prefix, sleep } from "./client.mjs";
import assert from "node:assert/strict";
console.log(prefix);
const a = await new Session(process.env.NODE_A).register(1);
const b = await new Session(process.env.NODE_B).register(2);
const c = await new Session().register(3);
const demo = new Session();
await demo.call("auth", { op: "demo" });
let st = await demo.call("state");
assert(st.rooms.length >= 10);
assert.equal(st.rooms[0].title, "周末出逃计划");
assert((await demo.call("messages?room=1")).length >= 7);
assert(!st.users.some((u) => u.id === a.id));
let events = [];
let ws = await b.connect((ev) => events.push(ev));
const { room } = await a.call("action", { op: "direct", users: [b.id] });
const m = { client: token(), body: "跨节点测试 🌊", room };
const first = await a.call("send", m);
assert.equal((await a.call("send", m)).id, first.id);
await sleep(200);
assert(events.some((e) => e.message?.body === m.body));
assert.equal((await b.call("state")).rooms[0].unread, 1);
await b.call("action", { op: "seen", room, id: first.id });
assert.equal((await b.call("state")).rooms[0].unread, 0);
await c.call("send", m, 403);
await c.call("action", { op: "star", room, id: first.id, value: true }, 403);
assert.equal((await c.call("messages?room=" + room)).length, 0);
await b.call("action", { op: "remove", room, id: first.id }, 403);
await b.call("action", { op: "star", room, id: first.id, value: true });
await b.call("action", {
  op: "react",
  emoji: "👍",
  room,
  id: first.id,
  value: true,
});
assert.equal((await b.call("messages?mode=stars"))[0].reactions["👍"][0], b.id);
ws.close();
let reply = await a.call("send", {
  client: token(),
  body: "离线测试",
  room,
  reply: first.id,
});
ws = await b.connect((ev) => events.push(ev));
const msgs = await b.call("messages?room=" + room);
assert.equal(msgs[0].id, reply.id);
assert.equal(msgs[0].reply.body, m.body);
await a.call("action", { op: "edit", room, id: reply.id, text: "修改" });
assert.equal(
  (await b.call("messages?room=" + room + "&q=修改"))[0].edited,
  true,
);
let f = new FormData();
f.set("room", room);
f.set("client", token());
f.set("file", new Blob(["file-ok"]), "test.txt");
let file = await a.call("send", f);
assert.equal(await b.call("file/" + file.id), "file-ok");
await c.call("file/" + file.id, null, 404);
await a.call("action", { op: "remove", id: file.id, room });
await b.call("file/" + file.id, null, 404);
const group = await c.call("action", {
  op: "group",
  text: "联调群",
  users: [a.id, b.id],
});
await c.call("action", { op: "notice", room: group.room, text: "公告" });
await c.call("send", { room: group.room, body: "全员消息", client: token() });
await sleep(300);
assert(events.some((e) => e.message?.room === group.room));
await a.call("action", { op: "pin", room: group.room, value: true });
await a.call("action", { op: "mute", room: group.room, value: true });
assert((await a.call("state")).rooms[0].muted);
await b.call("auth", { op: "logout" });
await sleep(200);
assert(ws.readyState >= 2);
await b.call("state", null, 401);
await b.call("auth", { op: "login", ...b.account });
assert((await b.call("state")).rooms.length === 2);
console.log(
  "PASS cross-node, auth, membership, private/group, idempotency, unread, catch-up, quotes, reactions, favorites, edit, search, uploads, recall, revocation",
);
