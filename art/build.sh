#!/bin/sh
# Draws the pictures on the first screen and saves them in public/img. Needs a Mac with Xcode's tools and Chrome.
# Usage: art/build.sh            (all of them, about 15 minutes on a small laptop)
#        art/build.sh wide tall  (only some)
set -e
cd "$(dirname "$0")"
work=$(mktemp -d)
swiftc -O render.swift -o "$work/render"
node layout.mjs
for name in ${@:-children sleigh tall wide}; do
  SCENE=scene.metal "$work/render" "$name.json" "$work/$name.png"
  case $name in wide) out=village ;; tall) out=village-tall ;; *) out=$name ;; esac
  node webp.mjs "$work/$name.png" "../public/img/$out.webp" .86
done
rm -r "$work"
