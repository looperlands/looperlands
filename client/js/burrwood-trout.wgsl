// Waterline endpoints in map tiles. Keep the six authored trout beats near
// their piers, then stagger a second run and two leaps at the plunge pool.
const troutRuns=array<vec4f,9>(
    vec4f(79.4,124.,81.56,123.8),    // Stump Square, west of the bridge
    vec4f(93.7,127.6,90.7,127.4),    // Stump Square, east
    vec4f(135.5,86.8,139.4,85.9),    // Kingfisher Reach
    vec4f(17.8,123.25,14.1,122.4),   // Toothmark Dam
    vec4f(131.5,396.,134.1,394.5),   // Trout Run, west fork
    vec4f(48.6,390.,45.6,390.44),    // The Siphon
    vec4f(140.45,393.45,143.5,391.), // Trout Run, east fork
    vec4f(128.9,540.8,135.2,540.6),  // Seven Falls, above the boardwalk
    vec4f(131.7,549.1,127.1,548.7)   // Seven Falls, below the boardwalk
);
// Height, flight duration, interval and first launch. The two forks alternate.
const troutTiming=array<vec4f,9>(
    vec4f(21.,.79,4.2,.35),vec4f(25.,.85,4.2,2.4),
    vec4f(30.,.89,3.8,.4),vec4f(27.,.87,4.,.7),
    vec4f(29.,.93,3.9,.26),vec4f(22.,.79,4.1,.38),
    vec4f(26.,.94,3.9,2.15),vec4f(38.,1.05,3.8,.29),
    vec4f(29.,.94,3.8,2.22)
);

fn troutSite(w:vec2f) -> u32 {
    let tile=w/16.;
    var site=0u;
    if(tile.y>535. && tile.y<552.){site=select(7u,8u,tile.y>544.);}
    else if(tile.y>385. && tile.y<398.){site=select(5u,select(4u,6u,tile.x>137.),tile.x>100.);}
    else if(tile.y>118. && tile.y<130.){site=select(3u,select(0u,1u,tile.x>86.),tile.x>60.);}
    else if(tile.y>81. && tile.y<89.){site=2u;}
    else {return 9u;}
    return site;
}
