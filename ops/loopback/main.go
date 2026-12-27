// Local camera-capable origin for the VM lab. Never listen on external adapters.
package main

import (
	"log"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"time"
)

func main() {
	if len(os.Args) != 2 {
		log.Fatal("pass the HTTP gateway URL")
	}
	upstream, err := url.Parse(os.Args[1])
	if err != nil || upstream.Host == "" || upstream.Scheme != "http" {
		log.Fatal("invalid gateway URL")
	}
	proxy := httputil.NewSingleHostReverseProxy(upstream)
	proxy.Transport = &http.Transport{MaxIdleConnsPerHost: 32, ResponseHeaderTimeout: 120 * time.Second}
	server := http.Server{Addr: "127.0.0.1:9080", ReadHeaderTimeout: 8 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != "127.0.0.1:9080" && r.Host != "localhost:9080" {
			http.Error(w, "local only", 403)
			return
		}
		proxy.ServeHTTP(w, r)
	})}
	log.Fatal(server.ListenAndServe())
}
