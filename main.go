package main

import (
	"context"
	"crypto/rand"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
	"golang.org/x/crypto/bcrypt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
)

//go:embed build/site schema.sql seed.sql
var files embed.FS
var db *pgxpool.Pool
var cache *redis.Client
var ctx = context.Background()
var instance = os.Getenv("NODE")

type M = map[string]any

func must(e error) {
	if e != nil {
		panic(e)
	}
}
func initDB() {
	tx, e := db.Begin(ctx)
	must(e)
	defer tx.Rollback(ctx)
	_, e = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(9283765)")
	must(e)
	schema, e := files.ReadFile("schema.sql")
	must(e)
	_, e = tx.Exec(ctx, string(schema))
	must(e)
	var empty bool
	must(tx.QueryRow(ctx, "SELECT NOT EXISTS(SELECT FROM people)").Scan(&empty))
	if empty && os.Getenv("DEMO") == "1" {
		seed, e := files.ReadFile("seed.sql")
		must(e)
		_, e = tx.Exec(ctx, string(seed))
		must(e)
		img, e := files.ReadFile("build/site/lake.webp")
		must(e)
		_, e = tx.Exec(ctx, "INSERT INTO blobs VALUES(15,$1)", img)
		must(e)
		_, e = tx.Exec(ctx, "UPDATE messages SET bytes=$1,mime='image/webp' WHERE id=15", len(img))
		must(e)
	}
	must(tx.Commit(ctx))
}
func main() {
	cfg, e := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	must(e)
	cfg.MaxConns = 25
	cfg.MinConns = 2
	cfg.ConnConfig.RuntimeParams["statement_timeout"] = "8000"
	db, e = pgxpool.NewWithConfig(ctx, cfg)
	must(e)
	cache = redis.NewClient(&redis.Options{Addr: os.Getenv("REDIS_ADDR"), Password: os.Getenv("REDIS_PASSWORD"), PoolSize: 48})
	must(cache.Ping(ctx).Err())
	_ = syncClock(ctx)
	initDB()
	go subscribe()
	go collectMetrics()
	go expireCalls()
	go func() {
		for range time.Tick(time.Minute) {
			cache.ZRemRangeByScore(ctx, "lm:online", "-inf", strconv.FormatInt(clusterTime()-1, 10))
		}
	}()
	mux := http.NewServeMux()
	site, _ := fs.Sub(files, "build/site")
	mux.Handle("/", http.FileServerFS(site))
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		c, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if db.Ping(c) != nil || cache.Ping(c).Err() != nil {
			fail(w, 503, "服务暂不可用")
			return
		}
		respond(w, M{"node": instance, "ok": true, "connections": count.Load()})
	})
	mux.HandleFunc("POST /api/auth", auth)
	mux.HandleFunc("GET /api/state", guard(state))
	mux.HandleFunc("GET /api/messages", guard(history))
	mux.HandleFunc("POST /api/send", guard(send))
	mux.HandleFunc("POST /api/action", guard(action))
	mux.HandleFunc("GET /api/file/{id}", guard(download))
	mux.HandleFunc("GET /ws", guard(connect))
	mux.HandleFunc("POST /api/call", guard(signalCall))
	mux.HandleFunc("GET /api/calls", guard(callHistory))
	mux.HandleFunc("GET /api/metrics", guard(metrics))
	mux.HandleFunc("GET /api/assistant", guard(assistant))
	mux.HandleFunc("POST /api/assistant", guard(assistant))
	srv := http.Server{Addr: os.Getenv("LISTEN"), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 45 * time.Second, WriteTimeout: 125 * time.Second, IdleTimeout: 75 * time.Second, MaxHeaderBytes: 32768,
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
			w.Header().Set("X-Lumen-Node", instance)
			if strings.HasPrefix(r.URL.Path, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			if strings.HasPrefix(r.URL.Path, "/api/") {
				w.Header().Set("Cache-Control", "no-store")
			}
			if r.Method == "POST" && r.Header.Get("X-Lumen") != "1" {
				fail(w, 403, "请求来源无效")
				return
			}
			defer func() {
				if v := recover(); v != nil {
					log.Printf("error %s %v", r.URL.Path, v)
					fail(w, 500, "服务暂时不可用，请稍后重试")
				}
			}()
			mux.ServeHTTP(w, r)
		})}
	log.Println("Lumen", instance, srv.Addr)
	log.Fatal(srv.ListenAndServe())
}
func respond(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(M{"error": msg})
}
func decode(w http.ResponseWriter, r *http.Request, x any) bool {
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 32768)).Decode(x) != nil {
		fail(w, 400, "请求格式无效")
		return false
	}
	return true
}
func token() string {
	var b [32]byte
	_, e := rand.Read(b[:])
	must(e)
	return hex.EncodeToString(b[:])
}
func sid(r *http.Request) string {
	if c, e := r.Cookie("lumen"); e == nil && len(c.Value) == 64 {
		return "lm:s:" + c.Value
	}
	return ""
}
func guard(f func(http.ResponseWriter, *http.Request, int)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var id int
		var e error = redis.Nil
		if s := sid(r); s != "" {
			id, e = cache.Get(r.Context(), s).Int()
		}
		if e != nil {
			if errors.Is(e, redis.Nil) {
				if r.URL.Path == "/api/state" && r.URL.Query().Has("init") {
					respond(w, M{"login": true, "demo": os.Getenv("DEMO") == "1"})
					return
				}
				fail(w, 401, "请先登录")
			} else {
				fail(w, 503, "会话服务暂不可用")
			}
			return
		}
		f(w, r, id)
	}
}
func limited(key string, n int, d time.Duration) bool {
	k := "lm:limit:" + key
	hits, e := cache.Incr(ctx, k).Result()
	must(e)
	if hits == 1 {
		cache.Expire(ctx, k, d)
	}
	return hits > int64(n)
}

var handlePattern = regexp.MustCompile("^[a-z0-9_]{3,24}$")
var hashSlots = make(chan struct{}, 4)

func auth(w http.ResponseWriter, r *http.Request) {
	var a struct {
		Op, Handle, Password, Name string
		Avatar, ID                 int
	}
	if !decode(w, r, &a) {
		return
	}
	old := sid(r)
	cookie := &http.Cookie{Name: "lumen", Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: 604800, Secure: os.Getenv("SECURE_COOKIE") == "1"}
	if a.Op == "logout" {
		revoke(old)
		cookie.MaxAge = -1
		http.SetCookie(w, cookie)
		respond(w, M{"ok": true})
		return
	}
	if limited("auth", 180, time.Minute) {
		fail(w, 429, "操作过于频繁，请稍后再试")
		return
	}
	var id int
	if a.Op == "demo" && os.Getenv("DEMO") == "1" {
		if a.ID < 1 {
			a.ID = 1
		}
		if db.QueryRow(ctx, "SELECT id FROM people WHERE id=$1 AND demo", a.ID).Scan(&id) != nil {
			fail(w, 401, "体验账号不可用")
			return
		}
	} else {
		a.Handle = strings.ToLower(strings.TrimSpace(a.Handle))
		a.Name = strings.TrimSpace(a.Name)
		if !handlePattern.MatchString(a.Handle) || len(a.Password) < 8 || len(a.Password) > 72 {
			fail(w, 400, "账号限 3–24 位字母、数字或下划线，密码限 8–72 字节")
			return
		}
		if limited("sign:"+a.Handle, 12, time.Minute) {
			fail(w, 429, "请稍后重试")
			return
		}
		select {
		case hashSlots <- struct{}{}:
			defer func() { <-hashSlots }()
		default:
			fail(w, 429, "登录繁忙，请稍后重试")
			return
		}
		if a.Op == "register" {
			if !valid(a.Name, 16) || a.Avatar < 0 || a.Avatar > 8 {
				fail(w, 400, "请填写 1–16 字的昵称并选择头像")
				return
			}
			h, e := bcrypt.GenerateFromPassword([]byte(a.Password), bcrypt.DefaultCost)
			must(e)
			e = db.QueryRow(ctx, "INSERT INTO people(handle,name,avatar,hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id", a.Handle, a.Name, a.Avatar, string(h)).Scan(&id)
			if errors.Is(e, pgx.ErrNoRows) {
				fail(w, 409, "账号已存在")
				return
			}
			must(e)
			publish(nil, M{"type": "directory"})
		} else if a.Op == "login" {
			var hash string
			if db.QueryRow(ctx, "SELECT id, hash FROM people WHERE handle=$1 AND NOT demo", a.Handle).Scan(&id, &hash) != nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(a.Password)) != nil {
				fail(w, 401, "账号或密码错误")
				return
			}
		} else {
			fail(w, 400, "请选择登录方式")
			return
		}
	}
	cookie.Value = token()
	must(cache.Set(ctx, "lm:s:"+cookie.Value, id, 7*24*time.Hour).Err())
	revoke(old)
	http.SetCookie(w, cookie)
	respond(w, M{"id": id})
}
func revoke(s string) {
	if s != "" {
		uid, e := cache.GetDel(ctx, s).Int()
		if e == nil {
			publish([]int{uid}, M{"type": "logout", "session": s})
		}
	}
}
func valid(s string, n int) bool {
	return strings.TrimSpace(s) != "" && len([]rune(s)) <= n && !strings.ContainsRune(s, 0)
}
func num(s string) int { x, _ := strconv.Atoi(s); return x }
func query(c context.Context, q string, args ...any) json.RawMessage {
	var data []byte
	must(db.QueryRow(c, "SELECT COALESCE(json_agg(t),'[]'::json) FROM ("+q+") t", args...).Scan(&data))
	return data
}
func state(w http.ResponseWriter, r *http.Request, uid int) {
	c := r.Context()
	var demo bool
	must(db.QueryRow(c, "SELECT demo FROM people WHERE id=$1", uid).Scan(&demo))
	users := query(c, "SELECT id,handle,name,avatar,demo FROM people WHERE demo=$1 ORDER BY id", demo)
	rooms := query(c, `SELECT r.id,r.title,r.kind,r.owner,r.notice,r.icon,x.pinned,x.muted,
 (SELECT json_object_agg(uid,seen) FROM members WHERE room=r.id) AS members,
 (SELECT count(*) FROM messages WHERE room=r.id AND id>x.seen AND sender<>$1 AND kind<>'removed') AS unread,
 m.body,m.kind AS lastkind,m.sender,m.at,coalesce(m.id,0) AS last
 FROM members x JOIN rooms r ON r.id=x.room
 LEFT JOIN LATERAL (SELECT * FROM messages WHERE room=r.id ORDER BY id DESC LIMIT 1) m ON true
 WHERE x.uid=$1 ORDER BY x.pinned DESC,coalesce(m.at,r.created) DESC`, uid)
	online, e := cache.ZRangeByScore(c, "lm:online", &redis.ZRangeBy{Min: fmt.Sprint(clusterTime()), Max: "+inf"}).Result()
	must(e)
	respond(w, M{"me": uid, "users": users, "rooms": rooms, "online": online})
}
func audience(room, uid int) []int {
	var ids []int
	must(db.QueryRow(ctx, "SELECT CASE WHEN bool_or(uid=$2) THEN array_agg(uid) END FROM members WHERE room=$1", room, uid).Scan(&ids))
	return ids
}
