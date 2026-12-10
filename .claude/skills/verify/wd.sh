#!/usr/bin/env bash
# Thin curl wrapper over tauri-driver's W3C WebDriver API; usage is in SKILL.md.
# The session id lives in $WD_DIR/session.json because shell state doesn't survive
# between the agent's Bash calls.
set -euo pipefail
dir=${WD_DIR:?set WD_DIR to a scratch folder}
base=http://127.0.0.1:4444
post() { curl -s -X POST "$1" -H 'Content-Type: application/json' -d @-; }
session() { echo "$base/session/$(jq -r .value.sessionId "$dir/session.json")"; }

case $1 in
  open)
    jq -n --arg app "$2" '{capabilities: {alwaysMatch: {browserName: "wry", "tauri:options": {application: $app}}}}' \
      | post "$base/session" > "$dir/session.json"
    jq -r .value.sessionId "$dir/session.json"
    # The session returns before the page mounts; on a cold Vite that takes seconds.
    for _ in $(seq 30); do
      [ "$("$0" js 'return document.body.innerText.trim().length > 0')" = true ] && exit 0
      sleep 1
    done
    echo "app rendered nothing within 30s: blank webview" >&2
    exit 1 ;;
  js)
    jq -n --arg s "$2" '{script: $s, args: []}' | post "$(session)/execute/sync" | jq -c .value ;;
  keys)
    jq -n --argjson a "$2" '{actions: [{type: "key", id: "kb", actions: $a}]}' | post "$(session)/actions" ;;
  click)
    jq -n --argjson x "$2" --argjson y "$3" '{actions: [{type: "pointer", id: "m", parameters: {pointerType: "mouse"},
      actions: [{type: "pointerMove", x: $x, y: $y}, {type: "pointerDown", button: 0}, {type: "pointerUp", button: 0}]}]}' \
      | post "$(session)/actions" ;;
  shot)
    curl -s "$(session)/screenshot" | jq -r .value | base64 -d > "$dir/$2.png"
    echo "$dir/$2.png" ;;
  quit)
    curl -s -X DELETE "$(session)" ;;
  *)
    echo "usage: wd.sh open <binary> | js <script> | keys <json> | click <x> <y> | shot <name> | quit" >&2
    exit 2 ;;
esac
