#!/bin/bash
# Working directory is the local legend cache, with the same Real-ESRGAN model as the HD trial.
set -eu
tools=$(cd "$(dirname "$0")" && pwd)
node "$tools/legend-hd.cjs" crop
pending=$(mktemp -d review-hd/pending.XXXXXX)
for i in review-hd/input/*.png;do
 if [ ! -s "review-hd/sr/${i##*/}" ];then ln "$i" "$pending/";fi
done
if [ -n "$(ls -A "$pending")" ];then
 ../realesrgan-ncnn-vulkan -i "$pending" -o review-hd/sr -m ../models -n realesrgan-x4plus-anime -s 4 -g 0 -t 256 -j 1:1:1 -f png
fi
rm -f "$pending"/*.png
rmdir "$pending"
