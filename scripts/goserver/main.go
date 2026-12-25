// Runs the Go service on a laptop; Vercel runs api/github.go by itself.
package main

import (
	"log"
	"net/http"
	"os"

	handler "codewithtejas/api"
)

func main() {
	http.HandleFunc("/api/github", handler.Handler)
	log.Fatal(http.ListenAndServe("127.0.0.1:"+os.Args[1], nil))
}
