// These flowers are painted in six distinct 32-pixel frames. Preserve each
// native pixel until brushed, then lean the fronds away from the player.
@group(0) @binding(16) var ferns: texture_2d<f32>;

fn bankPlant(local:vec2f, root:vec2f, left:f32) -> vec4f {
    let away=root-s.hero.xy;
    let brush=(1.-smoothstep(4.,24.,length(away)))*(1.-s.flags.y);
    let reach=smoothstep(3.,22.,-local.y);
    let bend=round(brush*reach*vec2f(clamp(away.x*.16,-1.,1.)*4.,2.));
    let p=local+vec2f(16.,32.)-bend;
    if(any(p<vec2f(0.)) || any(p>=vec2f(32.))){return vec4f(0.);}
    return textureLoad(ferns,vec2i(p+vec2f(left,0.)),0);
}
