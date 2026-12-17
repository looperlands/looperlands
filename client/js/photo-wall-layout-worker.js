// The renderer and pointer hit test use the same world-pixel rectangles.
(function () {
    const frames = Array.from({length: 6}, (_, i) => ({
        x: (i % 2) * 128 - 10, y: Math.floor(i / 2) * 22 - 67, width: 36, height: 22
    }));
    if (typeof define === 'function') define(function () {return frames;});
    else self.photoWallFrames = frames;
})();
