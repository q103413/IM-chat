package main

import (
	"encoding/json"
	"fmt"
	"github.com/gorilla/websocket"
	"github.com/redis/go-redis/v9"
	"net/http"
	"sync"
	"sync/atomic"
	"time"
)

type client struct {
	uid     int
	session string
	link    string
	queue   chan []byte
	done    chan struct{}
	once    sync.Once
}

var count atomic.Int64
var lock sync.RWMutex
var clients = make(map[int]map[*client]bool)
var upgrader = websocket.Upgrader{ReadBufferSize: 1024, WriteBufferSize: 4096, HandshakeTimeout: 5 * time.Second}

type envelope struct {
	To    []int
	Event M
}

func publish(to []int, event M) {
	data, e := json.Marshal(envelope{to, event})
	must(e)
	if err := cache.Publish(ctx, "lm:events", data).Err(); err != nil {
		fmt.Println("publish failed", err)
	}
}
func (p *client) stop() { p.once.Do(func() { close(p.done) }) }
func subscribe() {
	sub := cache.Subscribe(ctx, "lm:events")
	for entry := range sub.ChannelWithSubscriptions(redis.WithChannelSize(4096)) {
		if _, ok := entry.(*redis.Subscription); ok {
			deliver(envelope{Event: M{"type": "resync"}})
			continue
		}
		v, ok := entry.(*redis.Message)
		if !ok {
			continue
		}
		var ev envelope
		if json.Unmarshal([]byte(v.Payload), &ev) == nil {
			deliver(ev)
		}
	}
}
func deliver(ev envelope) {
	target, _ := ev.Event["target"].(string)
	except, _ := ev.Event["except"].(string)
	delete(ev.Event, "target")
	delete(ev.Event, "except")
	data, _ := json.Marshal(ev.Event)
	lock.RLock()
	defer lock.RUnlock()
	fanout := func(set map[*client]bool) {
		for p := range set {
			if ev.Event["type"] == "call" {
				if target != "" && target != p.link {
					continue
				}
				if except != "" && except == p.link {
					continue
				}
			}
			if ev.Event["type"] == "logout" {
				if p.session == ev.Event["session"] {
					p.stop()
				}
				continue
			}
			select {
			case p.queue <- data:
			default:
				p.stop()
			}
		}
	}
	if ev.To == nil {
		for _, s := range clients {
			fanout(s)
		}
	} else {
		for _, id := range ev.To {
			fanout(clients[id])
		}
	}
}
func online(p *client) {
	exp := float64(clusterTime() + 55)
	pipe := cache.Pipeline()
	pipe.ZAdd(ctx, "lm:online", redis.Z{Score: exp, Member: p.uid})
	key := linkKey(p.uid)
	pipe.ZAdd(ctx, key, redis.Z{Score: exp, Member: p.link})
	pipe.ZRemRangeByScore(ctx, key, "-inf", fmt.Sprint(clusterTime()))
	pipe.Expire(ctx, key, time.Minute)
	_, _ = pipe.Exec(ctx)
}
func connect(w http.ResponseWriter, r *http.Request, uid int) {
	conn, e := upgrader.Upgrade(w, r, nil)
	if e != nil {
		return
	}
	p := &client{uid: uid, link: token(), session: sid(r), queue: make(chan []byte, 128), done: make(chan struct{})}
	lock.Lock()
	if clients[uid] == nil {
		clients[uid] = map[*client]bool{}
	}
	clients[uid][p] = true
	count.Add(1)
	lock.Unlock()
	defer func() {
		lock.Lock()
		delete(clients[uid], p)
		if len(clients[uid]) == 0 {
			delete(clients, uid)
		}
		count.Add(-1)
		lock.Unlock()
		p.stop()
		conn.Close()
		cache.ZRem(ctx, linkKey(uid), p.link)
	}()
	online(p)
	conn.SetReadLimit(1024)
	conn.SetReadDeadline(time.Now().Add(time.Minute))
	conn.SetPongHandler(func(string) error { return conn.SetReadDeadline(time.Now().Add(time.Minute)) })
	go func() {
		defer p.stop()
		defer func() {
			if recover() != nil {
				fmt.Println("typing event failed")
			}
		}()
		var then time.Time
		for {
			var a struct {
				Type string
				Room int
			}
			if conn.ReadJSON(&a) != nil {
				return
			}
			if a.Type == "typing" && time.Since(then) > time.Second {
				then = time.Now()
				if ids := audience(a.Room, uid); len(ids) > 0 {
					publish(ids, M{"type": "typing", "room": a.Room, "uid": uid})
				}
			}
		}
	}()
	ticker := time.NewTicker(22 * time.Second)
	defer ticker.Stop()
	if conn.WriteJSON(M{"type": "ready", "node": instance, "uid": uid, "link": p.link}) != nil {
		return
	}
	for {
		select {
		case <-p.done:
			return
		case data := <-p.queue:
			conn.SetWriteDeadline(time.Now().Add(6 * time.Second))
			if conn.WriteMessage(websocket.TextMessage, data) != nil {
				return
			}
			pushes.Add(1)
		case <-ticker.C:
			if id, e := cache.Get(ctx, p.session).Int(); e != nil || id != uid {
				return
			}
			online(p)
			if conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second)) != nil {
				return
			}
		}
	}
}
