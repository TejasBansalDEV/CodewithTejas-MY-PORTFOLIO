#!/bin/sh
# Rebuilds public/desk.wasm. Only needed after changing wasm/src; the built file
# is committed so that hosts without Rust can still deploy.
set -e
cd "$(dirname "$0")/../wasm"
cargo test --quiet
cargo build --quiet --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/desk.wasm ../public/desk.wasm
ls -l ../public/desk.wasm | awk '{print "public/desk.wasm", $5, "bytes"}'
