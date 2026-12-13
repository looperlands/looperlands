#!/bin/bash

# Script to generate an optimized client build of LOOPERLANDS

BUILDDIR="../client-build"
PROJECTDIR="../client/js"
CURDIR=$(pwd)


echo "Deleting previous build directory"
rm -rf $BUILDDIR

echo "Building client with RequireJS"
cd $PROJECTDIR
node ../../bin/build-client.js || exit 1
cd $CURDIR

echo "Removing bundled sprite metadata"
# Standalone arcade games fetch the default Looper outside the world bundle.
find "$BUILDDIR/sprites" -type f ! -path "$BUILDDIR/sprites/clotharmor.json" -delete

echo "Removing config directory"
rm -rf $BUILDDIR/config

node "$CURDIR/check-client-assets.js" "$BUILDDIR" --prune-js || exit 1

echo "Moving build.txt to current dir"
mv $BUILDDIR/build.txt $CURDIR

echo "Build complete"
