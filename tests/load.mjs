import { Session, token, prefix, sleep } from "./client.mjs";
const sockets = [],
  total = Number(process.env.SOCKETS || 2000),
  rooms = 20,
  rounds = Number(process.env.ROUNDS || 30);
let openFail = 0,
  closed = 0,
  failed = 0,
  ok = 0,
  done = false;
const sends = new Map(),
  delays = [],
  acks = [],
  nodes = {};
console.log(prefix);
const users = [],
  pairs = [];
for (let i = 0; i < rooms; i++) {
  let a = await new Session().register(i * 2),
    b = await new Session().register(i * 2 + 1);
  users.push(a, b);
  let { room } = await a.call("action", { op: "direct", users: [b.id] });
  pairs.push({ a, room, clients: 0 });
}
const start = performance.now();
async function open(i) {
  let p = pairs[Math.floor((i % users.length) / 2)],
    seen = new Set();
  try {
    const s = await users[i % users.length].connect((e) => {
      if (
        e.type !== "new" ||
        !sends.has(e.message.client) ||
        e.message.room !== p.room ||
        seen.has(e.message.id)
      )
        return;
      seen.add(e.message.id);
      delays.push(performance.now() - sends.get(e.message.client));
    });
    sockets.push(s);
    p.clients++;
    nodes[s.node] = (nodes[s.node] || 0) + 1;
    s.on("close", () => {
      if (!done) closed++;
    });
  } catch (err) {
    if (!openFail) console.log(err.message);
    openFail++;
  }
}
for (let i = 0; i < total; i += 80) {
  await Promise.all(
    Array.from({ length: Math.min(total - i, 80) }, (_, j) => open(i + j)),
  );
  await sleep(55);
}
console.log(
  "Connected",
  sockets.length,
  nodes,
  "in",
  Math.round(performance.now() - start),
  "ms",
);
await sleep(1000);
let expected = 0,
  begin = performance.now();
for (let round = 0; round < rounds; round++) {
  await Promise.all(
    pairs.map(async (p) => {
      const client = token(),
        t = performance.now();
      sends.set(client, t);
      try {
        await p.a.call("send", {
          client,
          room: p.room,
          body: "Lumen IM 实时投递 " + round,
        });
        ok++;
        expected += p.clients;
        acks.push(performance.now() - t);
      } catch (e) {
        if (!failed) console.log(e.message);
        failed++;
      }
    }),
  );
  await sleep(Number(process.env.PACE_MS || 65));
}
let until = performance.now() + 8000;
while (delays.length < expected && performance.now() < until) await sleep(40);
const elapsed = performance.now() - begin;
function stats(a) {
  a.sort((x, y) => x - y);
  return [0.5, 0.95, 0.99, 1].map((p) =>
    Math.round(a[Math.ceil(p * a.length) - 1]),
  );
}
console.log(
  JSON.stringify(
    {
      date: new Date(),
      accounts: users.length,
      rooms,
      total,
      nodes,
      openFail,
      closed,
      ok,
      failed,
      expected,
      received: delays.length,
      elapsedMs: Math.round(elapsed),
      pushPerSec: Math.round((delays.length * 1000) / elapsed),
      delayMs_p50_95_99_max: stats(delays),
      ackMs_p50_95_99_max: stats(acks),
    },
    null,
    2,
  ),
);
done = true;
sockets.forEach((s) => s.close());
if (openFail + failed + closed || delays.length !== expected)
  process.exitCode = 1;
