#!/bin/sh
# Tạo 2 file MP3 thử nghiệm (âm thanh sin) cho bộ test. Cần ffmpeg.
cd "$(dirname "$0")" && mkdir -p audio && cd audio || exit 1
ffmpeg -loglevel error -y -f lavfi -i "sine=frequency=440:duration=24" -b:a 64k a.mp3
ffmpeg -loglevel error -y -f lavfi -i "sine=frequency=660:duration=20" -b:a 64k b.mp3
echo "Đã tạo audio/a.mp3 và audio/b.mp3"
