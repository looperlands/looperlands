// One travelling pressure front in world art pixels. The CPU pendulums
// and the GPU materials, treetops and particles sample the same field.
(function (root) {
    'use strict';
    class BurrwoodWind {
        constructor(view, weather) {
            const wind = weather?.wind ?? 0;
            this.x = wind < 0 ? -.96 : .96;
            this.y = .28;
            this.strength = view.reducedMotion ? 0 :
                Math.min(1.7, .8 + Math.abs(wind)*.42 + (view.storm || 0)*.56);
            this.time = view.reducedMotion ? 0 : (view.parallaxTime || 0) * .001;
        }

        sample(x, y) {
            const along = x*this.x + y*this.y;
            const cross = y*this.x - x*this.y;
            const wave = along - this.time*64;
            const crest = Math.max(0, Math.sin(wave*.015 + Math.sin(cross*.019)*.72));
            return this.strength * (.16 + .28*Math.sin(wave*.037 + cross*.013) + crest*crest*.97);
        }

        write(dest, index) {
            dest[index] = this.x;
            dest[index+1] = this.y;
            dest[index+2] = this.strength;
            dest[index+3] = this.time;
        }
    }

    BurrwoodWind.wgsl = `
fn gustAt(w:vec2f, wind:vec4f) -> f32 {
    let crosswind = dot(w,vec2f(-wind.y,wind.x));
    let wave = dot(w,wind.xy) - wind.w*64.;
    let crest = max(0.,sin(wave*.015 + sin(crosswind*.019)*.72));
    return wind.z*(.16 + .28*sin(wave*.037 + crosswind*.013) + crest*crest*.97);
}
`;
    root.BurrwoodWind = BurrwoodWind;
})(self);
