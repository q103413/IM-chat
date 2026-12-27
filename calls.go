package main

import (
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"net/http"
	"strings"
	"time"
)

func linkKey(uid int) string { return fmt.Sprintf("lm:links:%d", uid) }

func callHistory(w http.ResponseWriter, r *http.Request, uid int) {
	respond(w, query(r.Context(), `SELECT id,room,caller,callee,status,started,connected,ended FROM video_calls
 WHERE (caller=$1 OR callee=$1) AND ($2::int=0 OR room=$2) ORDER BY id DESC LIMIT 20`, uid, num(r.URL.Query().Get("room"))))
}

func expireCalls() {
	tick := time.NewTicker(2 * time.Second)
	defer tick.Stop()
	for range tick.C {
		rows, err := db.Query(ctx, `UPDATE video_calls SET ended=now(),outgoing='',incoming='',status=CASE WHEN status='ringing' THEN 'missed' ELSE 'lost' END
    WHERE ended IS NULL AND least(caller_until,callee_until)<now() RETURNING id,caller,callee,status`)
		if err != nil {
			continue
		}
		for rows.Next() {
			var id, a, b int
			var state string
			if rows.Scan(&id, &a, &b, &state) == nil {
				publish([]int{a, b}, M{"type": "call", "op": state, "id": id})
			}
		}
		rows.Close()
	}
}

type callRequest struct {
	Op, Link, SDP string
	ID, Room      int
}

func signalCall(w http.ResponseWriter, r *http.Request, uid int) {
	var a callRequest
	if !decode(w, r, &a) {
		return
	}
	c := r.Context()
	if limited(fmt.Sprint("rtc:", uid), 35, 10*time.Second) {
		fail(w, 429, "通话操作太频繁")
		return
	}
	expiry, err := cache.ZScore(c, linkKey(uid), a.Link).Result()
	if len(a.Link) != 64 || err != nil || expiry <= float64(clusterTime()) {
		fail(w, 403, "请等待实时连接恢复")
		return
	}
	tx, err := db.Begin(c)
	must(err)
	defer tx.Rollback(ctx)
	if a.Op == "invite" {
		if limited(fmt.Sprint("invite:", uid), 8, time.Minute) {
			fail(w, 429, "请稍后再拨")
			return
		}
		var other int
		err = tx.QueryRow(c, `SELECT b.uid FROM rooms r JOIN members a ON r.id=a.room AND a.uid=$1
   JOIN members b ON b.room=r.id AND b.uid<>$1 WHERE r.id=$2 AND r.kind='direct'`, uid, a.Room).Scan(&other)
		if errors.Is(err, pgx.ErrNoRows) {
			fail(w, 403, "只能呼叫私聊中的另一位成员")
			return
		}
		must(err)
		active, err := cache.ZCount(c, linkKey(other), fmt.Sprint(clusterTime()+1), "+inf").Result()
		must(err)
		if active == 0 {
			fail(w, 409, "对方不在线，请稍后再拨")
			return
		}
		// Serialize overlapping invites, including simultaneous A→B and B→A.
		for _, id := range []int{min(uid, other), max(uid, other)} {
			_, err = tx.Exec(c, "SELECT pg_advisory_xact_lock(2,$1)", id)
			must(err)
		}
		var busy bool
		must(tx.QueryRow(c, "SELECT EXISTS(SELECT FROM video_calls WHERE ended IS NULL AND (caller IN ($1,$2) OR callee IN ($1,$2)))", uid, other).Scan(&busy))
		if busy {
			fail(w, 409, "有一方正在通话中")
			return
		}
		must(tx.QueryRow(c, "INSERT INTO video_calls(room,caller,callee,outgoing) VALUES($1,$2,$3,$4) RETURNING id", a.Room, uid, other, a.Link).Scan(&a.ID))
		must(tx.Commit(c))
		publish([]int{other}, M{"type": "call", "op": "invite", "id": a.ID, "from": uid, "room": a.Room})
		respond(w, M{"id": a.ID})
		return
	}
	var caller, callee int
	var outgoing, incoming, status string
	err = tx.QueryRow(c, `SELECT caller,callee,outgoing,incoming,status FROM video_calls
  WHERE id=$1 AND ended IS NULL AND (caller=$2 OR callee=$2) AND least(caller_until,callee_until)>now() FOR UPDATE`, a.ID, uid).Scan(&caller, &callee, &outgoing, &incoming, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, 409, "通话已结束或不存在")
		return
	}
	must(err)
	origin := uid == caller
	if origin && a.Link != outgoing || !origin && incoming != "" && a.Link != incoming {
		fail(w, 403, "通话已在其他窗口处理")
		return
	}
	peer, target := caller, outgoing
	if origin {
		peer, target = callee, incoming
	}
	event := M{"type": "call", "op": a.Op, "id": a.ID, "from": uid, "target": target}
	switch a.Op {
	case "accept":
		if origin || status != "ringing" {
			fail(w, 409, "无法接听")
			return
		}
		_, err = tx.Exec(c, `UPDATE video_calls SET incoming=$1,status='connecting',
   caller_until=now()+interval '35 seconds',callee_until=now()+interval '35 seconds' WHERE id=$2`, a.Link, a.ID)
	case "offer", "answer":
		if status != "connecting" || origin != (a.Op == "offer") || !strings.HasPrefix(a.SDP, "v=0") || !strings.Contains(a.SDP, "m=video") {
			fail(w, 400, "无效的视频协商")
			return
		}
		event["sdp"] = a.SDP
	case "connected", "heartbeat":
		if status != "connecting" && status != "active" {
			fail(w, 409, "通话尚未接通")
			return
		}
		side := "caller_until"
		if !origin {
			side = "callee_until"
		}
		extra := ""
		if a.Op == "connected" {
			extra = ",status='active',connected=coalesce(connected,now())"
		} else if status != "active" {
			fail(w, 409, "连接尚未建立")
			return
		}
		_, err = tx.Exec(c, "UPDATE video_calls SET "+side+"=now()+interval '35 seconds'"+extra+" WHERE id=$1", a.ID)
		event = nil
	case "hangup":
		final := "ended"
		if status == "ringing" {
			if origin {
				final = "cancelled"
			} else {
				final = "declined"
			}
		}
		_, err = tx.Exec(c, "UPDATE video_calls SET status=$1,ended=now(),outgoing='',incoming='' WHERE id=$2", final, a.ID)
		event["op"] = final
	default:
		fail(w, 400, "无效的通话操作")
		return
	}
	must(err)
	must(tx.Commit(c))
	if event != nil {
		publish([]int{peer}, event)
	}
	if !origin && status == "ringing" && (a.Op == "accept" || a.Op == "hangup") {
		publish([]int{uid}, M{"type": "call", "id": a.ID, "op": "taken", "except": a.Link})
	}
	respond(w, M{"ok": true})
}
