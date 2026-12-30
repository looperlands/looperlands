// Report each occupied plate once, in map order, regardless of how many players share it.
function occupiedPlates(plates, positions) {
    const feet = [...positions.values()];
    return plates.filter(([x,y]) => feet.some(([i,j]) => i === x && j === y));
}

module.exports = {occupiedPlates};
