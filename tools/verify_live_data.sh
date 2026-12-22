#!/usr/bin/env bash
# verify_live_data.sh file1.json file2.json ... : compare local md5 to Pages (cache-busted), retry every 20 s up to ~4 min
SRC=/workspace/hot-sheet/_site; BASE=https://trucetime-alt.github.io/z93-hot-sheet
for f in "$@"; do
  want=$(md5sum "$SRC/$f" | cut -d' ' -f1); ok=0
  for i in $(seq 1 13); do
    got=$(curl -s -m 20 "$BASE/$f?x=$RANDOM$RANDOM" | md5sum | cut -d' ' -f1)
    [ "$got" = "$want" ] && { echo "OK $f ($want) try $i"; ok=1; break; }
    sleep 20
  done
  [ $ok = 1 ] || echo "MISMATCH $f want $want got $got"
done
