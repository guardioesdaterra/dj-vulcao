#!/bin/sh
# Deterministic synthetic tones and flat-color pictures, never commercial tracks.
set -eu
cd "$(dirname "$0")/fixtures"
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
ffmpeg -nostdin -loglevel error -y -f lavfi -i color=c=magenta:s=200x200 -frames:v 1 -threads 1 "$d/magenta.png"
ffmpeg -nostdin -loglevel error -y -f lavfi -i color=c=green:s=200x200 -frames:v 1 -threads 1 "$d/green.jpg"
ffmpeg -nostdin -loglevel error -y -f lavfi -i sine=frequency=460:duration=3 -i "$d/magenta.png" -map 0:a -map 1:v -c:a libmp3lame -c:v copy -id3v2_version 3 -disposition:v attached_pic -metadata title='Com Capa V3' art-v3.mp3
ffmpeg -nostdin -loglevel error -y -f lavfi -i sine=frequency=570:duration=3 -i "$d/green.jpg" -map 0:a -map 1:v -c:a libmp3lame -c:v copy -id3v2_version 4 -disposition:v attached_pic -metadata title='Com Capa V4' art-v4.mp3
ffmpeg -nostdin -loglevel error -y -f lavfi -i sine=frequency=680:duration=3 -c:a libmp3lame -metadata title='Sem Capa' art-none.mp3
