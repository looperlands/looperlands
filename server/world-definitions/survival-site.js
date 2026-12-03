// Rectangle coordinates are map tiles. Keep the sign and all four crew slots tied to it.
function layout({x,y,width,height}) {
    const cx=x+Math.floor((width-1)/2), cy=y+Math.floor(height/2);
    return {
        sign:{x:cx,y:y-1},
        starts:[[cx,cy],[cx+1,cy],[cx-1,cy],[cx,cy-1]],
        lanes:{west:[x,cy],east:[x+width-1,cy],north:[cx,y],south:[cx,y+height-1]}
    };
}

function validate(site,map) {
    const {x,y,width,height,waveSeconds,commonMob}=site;
    if (![x,y,width,height].every(Number.isSafeInteger) || width<5 || height<5 ||
        x<1 || y<2 || x+width>map.width || y+height>map.height) {
        throw new Error('Draw at least 5 × 5 tiles inside the map, with space for a sign just north.');
    }
    if (!Number.isInteger(waveSeconds) || waveSeconds<5 || waveSeconds>300) throw new Error('Choose a wave time from 5 to 300 seconds.');
    if (!['goblin','crab'].includes(commonMob)) throw new Error('Choose goblins or crabs for the common enemy.');
    const {sign}=layout(site);
    const blocked=new Set(map.collisions);
    const sceneAt=(tx,ty)=>(map.scenes || []).find(s=>tx>=s.x && ty>=s.y && tx<s.x+s.w && ty<s.y+s.h);
    const scene=sceneAt(sign.x,sign.y);
    function check(tx,ty) {
        const index=ty*map.width+tx;
        if (blocked.has(index) || map.staticEntities?.[index] || map.fishingTiles?.[index] ||
            (map.doors || []).some(door=>door.x===tx && door.y===ty) || sceneAt(tx,ty)!==scene) {
            throw new Error('Keep the arena and sign on open tiles in one scene. Check tile '+tx+', '+ty+'.');
        }
    }
    check(sign.x,sign.y);
    for(let ty=y;ty<y+height;ty++) for(let tx=x;tx<x+width;tx++) check(tx,ty);
}

module.exports={layout,validate};
