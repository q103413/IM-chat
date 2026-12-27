import WebSocket from "ws";
import { randomBytes } from "node:crypto";
export const base = process.env.URL_BASE || "http://127.0.0.1:9080";
export const token = () => randomBytes(12).toString("hex");
export const prefix =
  process.env.TEST_PREFIX || "lt" + token().slice(0, 8) + "_";
export class Session {
  constructor(url = base) {
    this.url = url;
  }
  async call(path, body, code = 200) {
    const file = body instanceof FormData;
    const res = await fetch(this.url + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "X-Lumen": "1",
        Cookie: this.cookie || "",
        ...(file ? {} : { "Content-Type": "application/json" }),
      },
      body: file ? body : body ? JSON.stringify(body) : undefined,
    });
    if (res.status !== code)
      throw Error(
        path + " " + res.status + " " + (await res.text()).slice(0, 120),
      );
    if (res.headers.has("set-cookie"))
      this.cookie = res.headers.get("set-cookie").split(";")[0];
    if (path.startsWith("file/") && code === 200) return res.text();
    return res.json();
  }
  async register(n) {
    this.account = {
      name: "联调" + n,
      handle: prefix + n,
      password: token(),
      avatar: n % 9,
    };
    this.id = (await this.call("auth", { op: "register", ...this.account })).id;
    return this;
  }
  connect(onEvent) {
    return new Promise((resolve, reject) => {
      let s = new WebSocket(this.url.replace("http", "ws") + "/ws", {
        headers: { Cookie: this.cookie, Origin: this.url },
        handshakeTimeout: 12000,
      });
      s.on("error", reject);
      s.on("message", (raw) => {
        let e = JSON.parse(raw);
        if (e.type === "ready") {
          s.node = e.node;
          s.link = e.link;
          resolve(s);
        } else onEvent(e);
      });
    });
  }
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
