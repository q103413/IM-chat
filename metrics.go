package main

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/redis/go-redis/v9"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

var writes, pushes, aiCount, effectCount atomic.Int64
var clockOffset atomic.Int64

// Use one time base for presence and charts without an extra Redis call per heartbeat.
func clusterTime() int64 {
	return time.Now().Add(time.Duration(clockOffset.Load())).Unix()
}
func syncClock(c context.Context) error {
	start := time.Now()
	stamp, err := cache.Time(c).Result()
	if err == nil {
		clockOffset.Store(int64(stamp.Sub(start.Add(time.Since(start) / 2))))
	}
	return err
}

type sample struct {
	At      int64   `json:"at"`
	Node    string  `json:"node"`
	Links   int64   `json:"links"`
	Sent    int64   `json:"sent"`
	Push    int64   `json:"push"`
	AI      int64   `json:"ai"`
	Effects int64   `json:"effects"`
	CPU     float64 `json:"cpu"`
	Memory  float64 `json:"memory"`
	DB      float64 `json:"db"`
	Cache   float64 `json:"cache"`
	Model   string  `json:"model"`
}

func cpuTicks() (total, idle float64) {
	b, _ := os.ReadFile("/proc/stat")
	line := strings.Fields(strings.SplitN(string(b), "\n", 2)[0])
	for i := 1; i < len(line) && i <= 8; i++ {
		n, _ := strconv.ParseFloat(line[i], 64)
		total += n
		if i == 4 || i == 5 {
			idle += n
		}
	}
	return
}
func memUsed() float64 {
	b, _ := os.ReadFile("/proc/meminfo")
	var total, available float64
	for _, l := range strings.Split(string(b), "\n") {
		fmt.Sscanf(l, "MemTotal: %f", &total)
		fmt.Sscanf(l, "MemAvailable: %f", &available)
	}
	if total == 0 || available == 0 {
		return -1
	}
	return 100 * (1 - available/total)
}
func elapsed(c context.Context, fn func(context.Context) error) float64 {
	start := time.Now()
	if fn(c) != nil {
		return -1
	}
	return float64(time.Since(start).Microseconds()) / 1000
}

const samplesKey = "lm:telemetry:v1"

func collectMetrics() {
	total, idle := cpuTicks()
	tick := time.NewTicker(2 * time.Second)
	defer tick.Stop()
	name := instance
	if name == "" {
		name = "local"
	}
	model := ""
	var checked time.Time
	for now := range tick.C {
		t, i := cpuTicks()
		s := sample{Node: name, At: now.Unix(), CPU: -1, Memory: memUsed(), Links: count.Load(), Sent: writes.Swap(0), Push: pushes.Swap(0), AI: aiCount.Swap(0), Effects: effectCount.Swap(0)}
		if t > total {
			s.CPU = 100 * (1 - (i-idle)/(t-total))
		}
		total, idle = t, i
		c, cancel := context.WithTimeout(ctx, 1600*time.Millisecond)
		s.DB = elapsed(c, db.Ping)
		s.Cache = elapsed(c, syncClock)
		s.At = clusterTime()
		if modelURL() != "" && now.Sub(checked) > 12*time.Second {
			checked = now
			model = "offline"
			req, e := http.NewRequestWithContext(c, "GET", modelURL()+"/models", nil)
			if e == nil {
				if k := os.Getenv("LUMEN_AI_KEY"); k != "" {
					req.Header.Set("Authorization", "Bearer "+k)
				}
				if res, e := http.DefaultClient.Do(req); e == nil {
					if res.StatusCode == 200 {
						model = modelName()
					}
					res.Body.Close()
				}
			}
		}
		s.Model = model
		b, _ := json.Marshal(s)
		pipe := cache.Pipeline()
		pipe.ZAdd(c, samplesKey, redis.Z{Score: float64(s.At), Member: string(b)})
		pipe.ZRemRangeByScore(c, samplesKey, "-inf", fmt.Sprint(s.At-300))
		pipe.Expire(c, samplesKey, 6*time.Minute)
		_, _ = pipe.Exec(c)
		cancel()
	}
}

func metrics(w http.ResponseWriter, r *http.Request, uid int) {
	c := r.Context()
	now := clusterTime()
	rows, e := cache.ZRangeByScore(c, samplesKey, &redis.ZRangeBy{Min: fmt.Sprint(now - 300), Max: "+inf"}).Result()
	must(e)
	points := make([]sample, 0, len(rows))
	for _, b := range rows {
		var s sample
		if json.Unmarshal([]byte(b), &s) == nil {
			points = append(points, s)
		}
	}
	online, e := cache.ZCount(c, "lm:online", fmt.Sprint(now), "+inf").Result()
	must(e)
	var calls, day int64
	must(db.QueryRow(c, "SELECT count(*) FROM video_calls WHERE ended IS NULL AND status='active'").Scan(&calls))
	// Share the rolling day count across dashboard viewers.
	if day, e = cache.Get(c, "lm:day-total").Int64(); e != nil {
		must(db.QueryRow(c, "SELECT count(*) FROM messages WHERE at>=now()-interval '24 hours'").Scan(&day))
		cache.Set(c, "lm:day-total", day, 6*time.Second)
	}
	respond(w, M{"now": now, "samples": points, "online": online, "calls": calls, "day": day})
}
