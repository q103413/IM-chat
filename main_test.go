package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMessageValidation(t *testing.T) {
	for _, c := range []struct {
		text string
		want bool
	}{
		{"   ", false}, {"\x00", false}, {"消息", true}, {"🍵好", true}, {"🍵好呀", false},
	} {
		if valid(c.text, 2) != c.want {
			t.Errorf("unexpected validation %q", c.text)
		}
	}
}
func TestSessionCookie(t *testing.T) {
	r := httptest.NewRequest("GET", "/ws", nil)
	if sid(r) != "" {
		t.Fatal("missing cookie")
	}
	r.AddCookie(&http.Cookie{Name: "lumen", Value: strings.Repeat("a", 64)})
	if sid(r) != "lm:s:"+strings.Repeat("a", 64) {
		t.Fatal("invalid cookie key")
	}
}
func TestRoomDeliveryAndSessionRevocation(t *testing.T) {
	newClient := func(id int, key string) *client {
		return &client{uid: id, session: key, queue: make(chan []byte, 1), done: make(chan struct{})}
	}
	a, b, c := newClient(1, "one"), newClient(1, "two"), newClient(2, "other")
	clients[1] = map[*client]bool{a: true, b: true}
	clients[2] = map[*client]bool{c: true}
	defer clear(clients)
	deliver(envelope{To: []int{1}, Event: M{"type": "new"}})
	if len(a.queue) != 1 || len(b.queue) != 1 || len(c.queue) != 0 {
		t.Fatal("delivery scope")
	}
	deliver(envelope{To: []int{1}, Event: M{"type": "logout", "session": "one"}})
	select {
	case <-a.done:
	default:
		t.Fatal("session still active")
	}
	select {
	case <-b.done:
		t.Fatal("other session revoked")
	default:
	}
	deliver(envelope{To: []int{1}, Event: M{"type": "new"}})
	select {
	case <-b.done:
	default:
		t.Fatal("slow consumer not disconnected")
	}
}
