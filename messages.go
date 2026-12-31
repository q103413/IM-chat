package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Build only the requested filters so room and attachment pages can use
// their (room, id) indexes even after PostgreSQL switches to a generic plan.
func historyQuery(q url.Values, uid int) (string, []any, error) {
	args := []any{uid}
	where := ""
	bind := func(value any) string {
		args = append(args, value)
		return "$" + strconv.Itoa(len(args))
	}
	for _, key := range []string{"room", "before", "after", "id", "mode", "q"} {
		if len(q[key]) > 1 {
			return "", nil, errors.New("请勿重复指定查询参数")
		}
	}
	hasRoom := q.Has("room") && q.Get("room") != "0"
	if hasRoom {
		room, err := strconv.ParseInt(q.Get("room"), 10, 32)
		if err != nil || room <= 0 {
			return "", nil, errors.New("无效的会话")
		}
		where += " AND m.room=" + bind(int(room))
	}
	mode := q.Get("mode")
	switch mode {
	case "", "chats":
		if !hasRoom && strings.TrimSpace(q.Get("q")) == "" {
			return "", nil, errors.New("请选择会话或输入搜索内容")
		}
	case "stars":
		where += " AND EXISTS(SELECT FROM stars WHERE uid=$1 AND msg=m.id)"
	case "files":
		where += " AND m.kind IN ('image','file')"
	default:
		return "", nil, errors.New("无效的消息筛选方式")
	}
	if term := q.Get("q"); term != "" {
		if strings.ContainsRune(term, 0) {
			return "", nil, errors.New("无效的搜索内容")
		}
		where += " AND strpos(lower(m.body),lower(" + bind(term) + "))>0"
	}
	order := "DESC"
	hasCursor := false
	for _, key := range []string{"before", "after", "id"} {
		if !q.Has(key) {
			continue
		}
		n, err := strconv.ParseInt(q.Get(key), 10, 64)
		if err != nil || n < 1 || hasCursor {
			return "", nil, errors.New("无效的消息位置")
		}
		hasCursor = true
		switch key {
		case "before":
			where += " AND m.id<" + bind(n)
		case "after":
			where += " AND m.id>" + bind(n)
			order = "ASC"
		case "id":
			if !hasRoom {
				return "", nil, errors.New("请选择会话")
			}
			where += " AND m.id=" + bind(n)
		}
	}
	sql := `SELECT m.id,m.room,m.sender,m.body,m.at,m.kind,m.bytes,m.edited,m.client,
 CASE WHEN p.id IS NULL THEN NULL ELSE json_build_object('id',p.id,'sender',p.sender,'body',left(p.body,100),'kind',p.kind) END AS reply,
 EXISTS(SELECT FROM stars WHERE uid=$1 AND msg=m.id) AS starred,
 (SELECT json_object_agg(emoji,ids) FROM (SELECT emoji,array_agg(uid) ids FROM reactions WHERE msg=m.id GROUP BY emoji) a) AS reactions
 FROM (SELECT m.* FROM messages m JOIN members a ON m.room=a.room
       WHERE a.uid=$1` + where + ` ORDER BY m.id ` + order + ` LIMIT 60) m
 LEFT JOIN messages p ON p.id=m.reply AND p.room=m.room
 ORDER BY m.id ` + order
	return sql, args, nil
}

func history(w http.ResponseWriter, r *http.Request, uid int) {
	sql, args, err := historyQuery(r.URL.Query(), uid)
	if err != nil {
		fail(w, 400, err.Error())
		return
	}
	respond(w, query(r.Context(), sql, args...))
}

type outgoing struct {
	Room, Reply          int
	Body, Client, Effect string
}

func send(w http.ResponseWriter, r *http.Request, uid int) {
	if limited(fmt.Sprint("send:", uid), 45, time.Second) {
		fail(w, 429, "发送频率过高，请稍后重试")
		return
	}
	var a outgoing
	var data []byte
	kind, typ := "text", ""
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		r.Body = http.MaxBytesReader(w, r.Body, 11<<20)
		if r.ParseMultipartForm(1<<20) != nil {
			fail(w, 400, "上传失败，单个文件上限 10 MB")
			return
		}
		defer r.MultipartForm.RemoveAll()
		f, h, e := r.FormFile("file")
		if e != nil || h.Size < 1 || h.Size > 10<<20 {
			fail(w, 400, "请选择 10 MB 以内的非空文件")
			return
		}
		defer f.Close()
		a = outgoing{Room: num(r.FormValue("room")), Reply: num(r.FormValue("reply")), Body: h.Filename, Client: r.FormValue("client")}
		if !valid(a.Body, 240) {
			fail(w, 400, "文件名过长")
			return
		}
		data, e = io.ReadAll(f)
		must(e)
		typ = http.DetectContentType(data)
		kind = "file"
		switch typ {
		case "image/jpeg", "image/png", "image/webp", "image/gif":
			kind = "image"
		}
	} else if !decode(w, r, &a) {
		return
	}
	a.Body = strings.TrimSpace(a.Body)
	if a.Effect != "" {
		label, ok := map[string]string{"fireworks": "绽放烟花", "hearts": "心动时刻", "stars": "许愿流星"}[a.Effect]
		if !ok || kind != "text" {
			fail(w, 400, "未知特效")
			return
		}
		if limited(fmt.Sprint("effect:", uid), 6, 10*time.Second) {
			fail(w, 429, "特效发送过快，请稍后再试")
			return
		}
		a.Body = label
		kind = "effect"
	}
	if !valid(a.Body, 4000) || !valid(a.Client, 80) {
		fail(w, 400, "消息不能为空或超过 4000 字")
		return
	}
	ids := audience(a.Room, uid)
	if len(ids) == 0 {
		fail(w, 403, "不是会话成员")
		return
	}
	c := r.Context()
	tx, e := db.Begin(c)
	must(e)
	defer tx.Rollback(ctx)
	// Serialize writes within one conversation so read cursors follow commit order.
	_, e = tx.Exec(c, "SELECT pg_advisory_xact_lock(1,$1)", a.Room)
	must(e)
	var reply json.RawMessage
	if a.Reply != 0 {
		e = tx.QueryRow(c, "SELECT json_build_object('id',id,'sender',sender,'body',left(body,100),'kind',kind) FROM messages WHERE id=$1 AND room=$2 AND kind<>'removed'", a.Reply, a.Room).Scan(&reply)
		if errors.Is(e, pgx.ErrNoRows) {
			fail(w, 400, "引用消息无效")
			return
		}
		must(e)
	}
	var id int
	var at time.Time
	e = tx.QueryRow(c, `INSERT INTO messages(room,sender,body,kind,client,reply,bytes,mime)
 VALUES($1,$2,$3,$4,$5,nullif($6::bigint,0),$7,$8) ON CONFLICT(sender,client) DO NOTHING RETURNING id,at`,
		a.Room, uid, a.Body, kind, a.Client, a.Reply, len(data), typ).Scan(&id, &at)
	if errors.Is(e, pgx.ErrNoRows) {
		must(tx.QueryRow(c, "SELECT id FROM messages WHERE sender=$1 AND client=$2", uid, a.Client).Scan(&id))
		respond(w, M{"id": id, "duplicate": true})
		return
	}
	must(e)
	if data != nil {
		_, e = tx.Exec(c, "INSERT INTO blobs VALUES($1,$2)", id, data)
		must(e)
	}
	must(tx.Commit(c))
	msg := M{"id": id, "sender": uid, "room": a.Room, "kind": kind, "body": a.Body, "at": at, "client": a.Client, "bytes": len(data), "reply": reply}
	writes.Add(1)
	if kind == "effect" {
		effectCount.Add(1)
	}
	publish(ids, M{"type": "new", "message": msg, "room": a.Room})
	respond(w, msg)
}
func download(w http.ResponseWriter, r *http.Request, uid int) {
	var name, typ, kind string
	var data []byte
	e := db.QueryRow(r.Context(), `SELECT m.body,m.mime,m.kind,b.data FROM messages m JOIN members a ON m.room=a.room AND a.uid=$1 JOIN blobs b ON b.id=m.id WHERE m.id=$2 AND m.kind IN ('image','file')`, uid, num(r.PathValue("id"))).Scan(&name, &typ, &kind, &data)
	if e != nil {
		fail(w, 404, "附件不存在或无访问权限")
		return
	}
	disposition := "attachment"
	if kind == "image" && !r.URL.Query().Has("download") {
		disposition = "inline"
	} else {
		typ = "application/octet-stream"
	}
	w.Header().Set("Content-Type", typ)
	w.Header().Set("Content-Disposition", mime.FormatMediaType(disposition, map[string]string{"filename": name}))
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
}

type change struct {
	Op, Text, Emoji  string
	Room, ID, Avatar int
	Users            []int
	Value            bool
}

func createRoom(w http.ResponseWriter, r *http.Request, uid int, a change) {
	c := r.Context()
	ids := []int{uid}
	seen := map[int]bool{uid: true}
	for _, id := range a.Users {
		if !seen[id] {
			ids = append(ids, id)
			seen[id] = true
		}
	}
	if len(ids) < 2 || len(ids) > 100 {
		fail(w, 400, "请选择 1 到 99 位成员")
		return
	}
	var n int
	must(db.QueryRow(c, "SELECT count(*) FROM people WHERE id=ANY($1::int[]) AND demo=(SELECT demo FROM people WHERE id=$2)", ids, uid).Scan(&n))
	if n != len(ids) {
		fail(w, 400, "用户不存在")
		return
	}
	var pair *string
	kind := "group"
	if a.Op == "direct" && len(ids) == 2 {
		kind = "direct"
		key := fmt.Sprintf("%d:%d", min(uid, ids[1]), max(uid, ids[1]))
		pair = &key
		a.Text = ""
	} else if !valid(a.Text, 36) {
		fail(w, 400, "请填写群名称")
		return
	}
	tx, e := db.Begin(c)
	must(e)
	defer tx.Rollback(ctx)
	var room int
	must(tx.QueryRow(c, "INSERT INTO rooms(title,owner,kind,pair) VALUES($1,$2,$3,$4) ON CONFLICT(pair) DO UPDATE SET pair=excluded.pair RETURNING id", a.Text, uid, kind, pair).Scan(&room))
	_, e = tx.Exec(c, "INSERT INTO members(uid,room) SELECT unnest($1::int[]),$2 ON CONFLICT DO NOTHING", ids, room)
	must(e)
	must(tx.Commit(c))
	publish(ids, M{"type": "rooms", "room": room})
	respond(w, M{"room": room})
}
func action(w http.ResponseWriter, r *http.Request, uid int) {
	var a change
	if !decode(w, r, &a) {
		return
	}
	if limited(fmt.Sprint("action:", uid), 90, time.Second) {
		fail(w, 429, "操作过于频繁")
		return
	}
	a.Text = strings.TrimSpace(a.Text)
	c := r.Context()
	if a.Op == "group" || a.Op == "direct" {
		createRoom(w, r, uid, a)
		return
	}
	if a.Op == "profile" {
		if !valid(a.Text, 16) || a.Avatar < 0 || a.Avatar > 8 {
			fail(w, 400, "请输入昵称")
			return
		}
		tag, e := db.Exec(c, "UPDATE people SET name=$1,avatar=$2 WHERE id=$3 AND NOT demo", a.Text, a.Avatar, uid)
		must(e)
		if tag.RowsAffected() == 0 {
			fail(w, 403, "体验账号不可编辑")
			return
		}
		publish(nil, M{"type": "directory"})
		respond(w, M{"ok": true})
		return
	}
	ids := audience(a.Room, uid)
	if len(ids) == 0 {
		fail(w, 403, "不是会话成员")
		return
	}
	event := M{"room": a.Room, "type": "update", "op": a.Op, "id": a.ID, "uid": uid}
	if a.Op == "seen" || a.Op == "star" || a.Op == "react" || a.Op == "edit" || a.Op == "remove" {
		var exists bool
		must(db.QueryRow(c, "SELECT EXISTS(SELECT FROM messages WHERE room=$1 AND id=$2)", a.Room, a.ID).Scan(&exists))
		if !exists {
			fail(w, 404, "消息不存在")
			return
		}
	}
	switch a.Op {
	case "pin", "mute":
		col := map[string]string{"pin": "pinned", "mute": "muted"}[a.Op]
		_, e := db.Exec(c, "UPDATE members SET "+col+"=$1 WHERE room=$2 AND uid=$3", a.Value, a.Room, uid)
		must(e)
		ids = []int{uid}
		event["type"] = "rooms"
	case "seen":
		tag, e := db.Exec(c, "UPDATE members SET seen=$1 WHERE room=$2 AND uid=$3 AND seen<$1", a.ID, a.Room, uid)
		must(e)
		if tag.RowsAffected() == 0 {
			respond(w, M{"ok": true})
			return
		}
		event["type"] = "seen"
	case "star":
		cmd := "DELETE FROM stars WHERE uid=$1 AND msg=$2"
		if a.Value {
			cmd = "INSERT INTO stars VALUES($1,$2) ON CONFLICT DO NOTHING"
		}
		_, e := db.Exec(c, cmd, uid, a.ID)
		must(e)
		ids = []int{uid}
	case "react":
		if !valid(a.Emoji, 8) {
			fail(w, 400, "无效表情")
			return
		}
		cmd := "DELETE FROM reactions WHERE uid=$1 AND msg=$2 AND emoji=$3"
		if a.Value {
			cmd = "INSERT INTO reactions VALUES($1,$2,$3) ON CONFLICT DO NOTHING"
		}
		_, e := db.Exec(c, cmd, uid, a.ID, a.Emoji)
		must(e)
	case "edit", "remove":
		if a.Op == "edit" && !valid(a.Text, 4000) {
			fail(w, 400, "内容为空或过长")
			return
		}
		tx, e := db.Begin(c)
		must(e)
		defer tx.Rollback(ctx)
		cmd := "UPDATE messages SET body=$1,edited=true WHERE sender=$2 AND id=$3 AND kind='text'"
		if a.Op == "remove" {
			cmd = "UPDATE messages SET body=$1,kind='removed',bytes=0 WHERE sender=$2 AND id=$3 AND kind<>'removed'"
			a.Text = ""
		}
		tag, e := tx.Exec(c, cmd, a.Text, uid, a.ID)
		must(e)
		if tag.RowsAffected() == 0 {
			fail(w, 403, "仅可操作自己发送的有效消息")
			return
		}
		if a.Op == "remove" {
			_, e = tx.Exec(c, "DELETE FROM blobs WHERE id=$1", a.ID)
			must(e)
		}
		must(tx.Commit(c))
	case "notice":
		if len([]rune(a.Text)) > 500 {
			fail(w, 400, "公告最多 500 字")
			return
		}
		tag, e := db.Exec(c, "UPDATE rooms SET notice=$1 WHERE id=$2 AND owner=$3 AND kind='group'", a.Text, a.Room, uid)
		must(e)
		if tag.RowsAffected() == 0 {
			fail(w, 403, "仅群主可以更新公告")
			return
		}
		event["type"] = "rooms"
	default:
		fail(w, 400, "无效操作")
		return
	}
	publish(ids, event)
	respond(w, M{"ok": true})
}
