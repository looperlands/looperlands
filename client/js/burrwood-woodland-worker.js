// Woodland accents live below the high foliage and behind game actors.
// Coordinates refer to painted roots, banks and clearings in Burrwood.
(function (root) {
    'use strict';
    const tile = 16;
    const clamp = n => Math.max(0, Math.min(1, n));

    // [root tile x, y, foliage]. Leave the centre of each glade open.
    const autumn = 1, blossom = 2;
    const trees = [
        // Stump Woods
        [87,95,autumn], [91,98,autumn], [84,101], [79,101], [95,103], [98,103],
        // Briarberry Covert, Heron Brook and the Heron Steps
        [29,10], [37,15,autumn], [41,15,autumn], [47,13], [52,17,autumn], [83,15],
        [90,14], [96,15], [92,20], [100,10], [140,28], [134,35],
        // Toothmark Dam and Kingfisher Reach
        [43,103], [46,105], [52,105], [125,131,autumn], [120,128,autumn], [127,134,autumn],
        // Sky Trail. The Rookery, Kite Crossing, then the gold canopy of Crown Post.
        [14,192], [16,195], [30,197], [38,193], [37,180], [25,178],
        [17,222], [38,221], [18,242], [32,243],
        [73,181], [71,185], [87,175], [93,176], [82,214], [97,212],
        [101,217], [76,231], [83,234], [95,235],
        [135,177,autumn], [143,174,autumn], [148,176,autumn], [157,181,autumn],
        [135,191,autumn], [126,191,autumn], [159,191,autumn], [149,229,autumn],
        [131,242,autumn], [146,248,autumn], [158,243,autumn],
        // Trout Run. Keep bracken clear of the boardwalks.
        [131,370], [137,372], [145,374], [147,377], [159,367],
        [113,384], [119,385], [122,386], [126,385], [108,395], [111,397],
        [124,397], [122,404], [128,405], [148,389], [151,392], [150,396],
        [144,405], [151,406], [159,388], [163,395], [160,401], [166,401],
        // The Flying Yard
        [6,512,autumn], [36,510,autumn], [14,524], [14,528], [24,529,autumn],
        [43,531], [51,532,autumn], [10,544], [18,545], [13,551,autumn], [50,556],
        // Sundew Mere
        [72,515], [79,511], [82,511], [87,505], [92,507], [102,513],
        // Seven Falls. The upper pool, spray zone, then the river islands.
        [119,516,autumn], [124,512], [131,514], [143,520], [150,525], [155,527],
        [122,535], [143,536,autumn], [159,534], [162,540],
        [127,558], [134,514], [166,555], [127,571], [145,574], [152,574],
        // The Upside Down
        [38,596,blossom], [39,593,autumn], [60,593,autumn], [67,597,autumn],
        [72,607,blossom], [78,608,blossom], [92,608,blossom], [99,591,autumn],
        [108,588,autumn], [119,596,blossom], [126,598,blossom]
    ];
    // Weathered wood | moss | bracken | fallen leaves. Thin ink outlines
    // and a short sunlit edge keep the shapes legible against noisy grass.
    const colours = {
        ink:'251932', shade:'421f30', bark:'73312b', ridge:'a14b29', amber:'d67a34', sap:'ffa849',
        pine:'093e35', moss:'28733c', lime:'7aa937', leaf:'c3de53',
        deep:'104b43', jade:'138150', fern:'4caf44', tip:'b6e451',
        rust:'a94c21', gold:'ef9630', straw:'ffda74', cream:'ffecbd',
        cap:'ac5031', rim:'ffc666', blue:'5392ae', teal:'67cbb3', lilac:'b1a3dd',
        night:'170f22', shadow:'16122986', dim:'0c294652', light:'dbff80', halo:'51eada'
    };

    // Bake native-resolution pixel art into one premultiplied sheet. Each
    // placement, including the trailing vines, is just one sprite per frame.
    function art() {
        const width = 256, height = 256;
        const pixels = new Uint8Array(width * height * 4);
        const palette = {};
        for (const [key, hex] of Object.entries(colours)) {
            const rgba = root.GpuActorBatch.rgba('#' + hex);
            palette[key] = rgba.map((v, i) => Math.round(v * 255 * (i === 3 ? 1 : rgba[3])));
        }
        let left = 0, top = 0;
        function dot(x, y, colour) {
            pixels.set(palette[colour], ((top + Math.round(y)) * width + left + Math.round(x)) * 4);
        }
        function oval(x, y, rx, ry, colour) {
            for (let j = -ry; j <= ry; j++) {
                const span = Math.floor(rx * Math.sqrt(1 - (j / (ry + .4)) ** 2));
                for (let i = -span; i <= span; i++) dot(x + i, y + j, colour);
            }
        }
        function stroke(x, y, u, v, colour) {
            const steps = Math.max(1, Math.abs(x - u), Math.abs(y - v));
            for (let i = 0; i <= steps; i++) dot(x + (u - x) * i / steps, y + (v - y) * i / steps, colour);
        }

        function frond(x, y, side, warm) {
            const stem = warm ? 'rust' : 'deep', blade = warm ? 'gold' : 'fern';
            const tip = warm ? 'straw' : 'tip';
            for (let i = 0; i < 10; i++) {
                const u = x + side * i, v = y - Math.round(i * (1.85 - i * .112));
                dot(u, v + 1, stem);
                dot(u, v, blade);
                if (i % 2 === 0) {
                    stroke(u, v - 1, u, v - 3 + Math.floor(i / 4), blade);
                    dot(u, v - 3 + Math.floor(i / 4), tip);
                    stroke(u + side, v + 1, u + side * 3, v + 1, stem);
                }
            }
        }
        function fern(x, y, warm) {
            oval(x, y, 10, 2, 'dim');
            frond(x, y, -1, warm);
            frond(x, y - 1, 1, warm);
            stroke(x, y - 1, x + 1, y - 10, warm ? 'rust' : 'jade');
            for (let h = 4; h <= 10; h += 2) {
                stroke(x, y - h, x - 2, y - h - 2, warm ? 'gold' : 'fern');
                stroke(x + 1, y - h, x + 3, y - h - 2, warm ? 'straw' : 'tip');
            }
        }

        function ivy(x, end, side, warm, flowers) {
            for (let i = 0; i < end; i++) {
                const u = x + Math.round(1.7 * Math.sin(i * .32));
                dot(u, i, warm ? 'shade' : 'pine');
                if (i % 3) continue;
                side *= -1;
                oval(u + side * 2, i + 1, 2, 1, warm ? 'shade' : 'deep');
                stroke(u, i, u + side * 3, i + 1, warm ? 'rust' : 'jade');
                dot(u + side * 2, i, warm ? 'gold' : i % 2 ? 'lime' : 'fern');
                dot(u + side * 3, i + 2, warm ? 'amber' : 'moss');
                if (flowers && i > 18 && i % 9 === 0) {
                    const bud = u + side * 3;
                    oval(bud, i + 3, 2, 1, 'blue');
                    stroke(bud, i + 2, bud, i + 6, 'lilac');
                    stroke(bud - 1, i + 3, bud + 1, i + 3, 'lilac');
                    dot(bud, i + 2, 'cream');
                }
            }
        }
        function bracket(x, y, size) {
            oval(x, y, size + 1, 2, 'shade');
            oval(x, y, size, 1, 'cream');
            oval(x, y - 1, size, 1, 'cap');
            stroke(x - size + 1, y, x + size - 1, y, 'amber');
            stroke(x - size + 2, y - 2, x, y - 2, 'rim');
        }
        function oak(foliage, knot) {
            const warm = foliage === autumn;
            // The existing bark shows between the raised ribs. Their ends
            // curl onto the grass on both sides of the collision tile.
            for (const side of [-1, 1]) {
                for (let i = 0; i < 26; i++) {
                    const x = 33 + side * (i + 3);
                    const y = Math.round(46 + i * .22 - 11 * Math.exp(-i / 6) + Math.sin(i * .44 + side));
                    const radius = Math.max(0, 4 - Math.floor(i / 6));
                    stroke(x, y - radius, x, y + radius + 1, 'shade');
                    if (radius) {
                        stroke(x, y - radius, x, y + radius - 1, 'bark');
                        dot(x, y - radius, i % 7 ? 'ridge' : 'amber');
                        if (i < 9 || i > 14 && i < 21) {
                            dot(x, y - radius, 'moss');
                            dot(x, y - radius - 1, i % 3 ? 'lime' : 'leaf');
                        }
                    }
                }
            }
            if (warm) {
                ivy(12, 41, -1, true);
                ivy(18, 30, 1, true);
            } else {
                ivy(9, knot ? 31 : 41, 1, false, foliage === blossom);
                ivy(16, 29, -1);
                ivy(55, knot ? 42 : 34, -1, false, foliage === blossom);
            }
            const s = warm ? 1 : -1;
            if (knot) {
                oval(34, 33, 6, 8, 'bark');
                oval(33, 33, 5, 7, 'ridge');
                oval(33, 34, 5, 6, 'shade');
                oval(33, 34, 4, 5, 'night');
                stroke(30, 40, 35, 40, 'lime');
            } else {
                bracket(33 + 8 * s, 29, 3);
                bracket(33 + 10 * s, 33, warm ? 4 : 5);
                if (!warm) bracket(33 + 8 * s, 37, 2);
            }
            fern(33 - 18 * s, 49, warm);
        }

        // A bark tube with broken side shoots. The wet span droops in the
        // middle and carries moss and a curtain of roots over the brook.
        function log(span, wet) {
            const baseline = i => 22 + Math.round(3 * Math.sin(i * .069) - i * .032);
            for (const [i, side] of [[19,-1],[span - 25,1]]) {
                const x = i + side * 9, y = baseline(i);
                for (let h = -2; h <= 2; h++) {
                    stroke(i + h, y, x + h, y - 15, h === 0 ? 'ridge' : 'shade');
                }
                stroke(x - 1, y - 15, x + 1, y - 15, 'amber');
                stroke(x, y - 9, x + side * 7, y - 13, 'shade');
                oval(x + side * 6, y - 14, 3, 1, 'moss');
                dot(x + side * 5, y - 15, 'leaf');
            }
            for (let i = 5; i <= span - 10; i++) {
                const y = baseline(i);
                const r = (wet ? 5 : 6) + Math.floor(i * 3 / span);
                stroke(i, y + r, i, y + r + 3, 'shadow');
                for (let h = -r; h <= r; h++) {
                    const grain = Math.sin(h * 2.4 + i * .13) + Math.sin(h * 3 - i * .07);
                    let c = grain > 1 ? 'ridge' : grain < -.3 ? 'shade' : 'bark';
                    if (h === -r + 1 || h < 0 && grain > 1.65) c = 'amber';
                    if (Math.abs(h) === r) c = 'ink';
                    dot(i, y + h, c);
                }
                if (Math.sin(i * .32) > -.64 || i < 17) {
                    const depth = 1 + i % 3;
                    stroke(i, y - r - 1, i, y - r + depth, 'moss');
                    dot(i, y - r - 1, i % 4 ? 'lime' : 'leaf');
                }
            }
            const x = span - 9, y = baseline(x);
            oval(x, y, 7, 8, 'ink');
            oval(x, y, 6, 7, 'ridge');
            oval(x, y, 6, 6, 'amber');
            oval(x, y + 1, 5, 6, 'bark');
            oval(x, y + 1, 4, 5, 'night');
            if (wet) {
                // Splintered ends, with the fork snagged in the bank.
                for (const [dx,dy] of [[-12,-6],[11,-5],[13,5]]) {
                    stroke(x, y + 1, x + dx, y + dy, 'shade');
                    stroke(x, y, x + dx, y + dy - 1, 'ridge');
                }
                oval(x, y, 4, 5, 'ridge');
                oval(x + 1, y - 1, 3, 4, 'amber');
                stroke(x + 1, y, x + 3, y + 5, 'bark');
                for (const i of [25,31,34,52,54,57]) {
                    const v = baseline(i) + 6;
                    stroke(i, v, i - 2, v + 4 + i % 5, 'pine');
                    dot(i - 2, v + 4 + i % 5, 'fern');
                }
            } else bracket(20, 20, 3);
            fern(12, 30, false);
        }

        function mushroom(x, y, h, cap) {
            oval(x, y, 3, 1, 'shadow');
            stroke(x - 1, y, x, y - h, 'shade');
            stroke(x, y, x + 1, y - h, 'cream');
            stroke(x + 1, y, x + 2, y - h, 'rim');
            const r = h > 4 ? 4 : 3;
            oval(x + 1, y - h, r, 2, 'ink');
            oval(x + 1, y - h, r - 1, 1, 'cream');
            oval(x + 1, y - h - 1, r, 1, cap);
            stroke(x, y - h - 2, x + 2, y - h - 2, cap);
            stroke(x, y - h - 3, x + 2, y - h - 3, cap);
            dot(x, y - h - 2, 'cream');
            dot(x + 3, y - h - 1, 'cream');
        }

        function rushes() {
            oval(13, 24, 11, 2, 'dim');
            for (const [x,y] of [[6,11],[13,6],[20,9]]) {
                stroke(x, y, 13, 23, 'pine');
                stroke(x + 1, y, 14, 23, 'lime');
                stroke(x, y - 5, x, y + 2, 'shade');
                stroke(x + 1, y - 4, x + 1, y + 1, 'ridge');
                stroke(x, y - 3, x, y, 'amber');
                dot(x, y - 4, 'straw');
            }
            for (let i = 0; i < 10; i++) {
                const x = 1 + i * 3, y = 12 + i * 7 % 10, u = 8 + i;
                stroke(u, 24, x, y, 'deep');
                stroke(u + 1, 23, x + 1, y, 'moss');
                stroke(u + 2, 23, x + 2, y + 1, 'lime');
                dot(x + 1, y, 'leaf');
            }
        }

        // Pack by rows with a gutter between neighbouring sprites.
        oak();
        left = 72;
        oak(autumn);
        left = 144;
        oak(null, true);
        left = 0; top = 64;
        log(96, true);
        left = 104;
        log(56, false);
        left = 168;
        oak(blossom);
        left = 216; top = 0;
        rushes();
        top = 112;
        for (let i = 0; i < 2; i++) {
            left = i * 32;
            fern(14, 17, i === 1);
            left += 64;
            mushroom(7, 14, 6, i ? 'lilac' : 'teal');
            mushroom(14, 15, 3, i ? 'blue' : 'lilac');
        }
        left = 128;
        mushroom(5, 12, 6, 'teal');
        left = 144;
        mushroom(5, 12, 4, 'lilac');
        left = 0; top = 144;
        for (let i = 0; i < 70; i++) {
            const x = i * 37 % 62 + 1, y = Math.round(10 + Math.sin(i * 45) * 7);
            const c = ['amber','rust','moss','lime','gold','ridge'][i % 6];
            stroke(x, y, x + 1, y - i % 2, c);
        }
        // Soft halos and bright pinpoints share the composited light layer.
        for (const [offset, colour] of [[0,'halo'], [32,'light']]) {
            for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) {
                const radial = clamp(1 - Math.hypot(x, y) / 14);
                const intensity = Math.round(255 * (radial > .92 ? 1 : .68 * radial ** 2));
                const p = ((y + 192) * width + x + offset + 15) * 4;
                pixels.set(palette[colour].map(c => Math.round(c * intensity / 255)), p);
            }
        }
        return {width,height,pixels};
    }
    function atlas(device) {
        const {width,height,pixels} = art();
        return root.GpuActorBatch.texture(device, 'Burrwood old growth', width, height, pixels);
    }

    // Sheet rectangles include an anchor in art pixels, measured from the
    // top left. The base of a tree is the south edge of its last tile.
    const oak = [0,0,68,56,33,48], maple = [72,0,68,56,33,48], knot = [144,0,68,56,33,48];
    const lilacOak = [168,64,68,56,33,48], reed = [216,0,32,28,14,24];
    const fallen = [0,64,104,44,48,22], hollow = [104,64,56,40,28,25];
    const fern = [0,112,28,20,14,17], dryFern = [32,112,28,20,14,17];
    const cyan = [64,112,20,18,10,15], lilac = [96,112,20,18,10,15];
    const large = [128,112,12,16,6,12], small = [144,112,12,16,6,12];
    const leaves = [0,144,64,20,32,10];
    const dew = [0,177,31,31,15,15], firefly = [32,177,31,31,15,15];

    // These are scenery, distinct from both ends of the woodpecker phone.
    const fireflyHollow = [39,16];
    const hollows = [[80,103],fireflyHollow,[49,106],[99,513],[121,388],[147,535],[14,530],[34,194]];
    const rings = [[87.5,101,19,12],[88,509,37,22],[142,529,27,17],[163,404,21,15]];
    const banks = [
        [114,399],[121,400],[126,397],[129,393],[141,391],[141,396],[144,392],[150,384],[168,404],
        [17,525],[28,508],[9,515],[19,553],[46,523],
        [137,508],[156,520],[164,513],[120,539],[126,552],[132,553],[151,545],[164,557]
    ];
    const undergrowth = [
        [84,102],[86,100],[92,99],[96,104],[99,104],[80,102],
        [38,16],[44,14],[46,15],[50,16],[30,11],[82,16],[91,12],
        [93,19],[97,17],[136,35],[44,106],[45,106],[48,105],
        [123,133],[129,134],[74,182],[72,186],[74,514],[81,512],
        [83,512],[85,507],[92,508],[94,508],[103,514],
        [15,194],[31,196],[36,194],[37,181],[16,223],[36,222],[19,243],[33,242],
        [87,176],[88,188],[80,215],[83,215],[96,213],[100,218],[86,233],[93,234],
        [137,178],[146,177],[155,192],[159,189],[148,230],[131,243],[149,248],
        [138,373],[134,373],[145,376],[124,387],[118,386],[112,398],[122,397],[127,405],
        [147,390],[149,393],[149,396],[152,406],[160,403],[165,402],
        [14,526],[23,530],[45,532],[51,533],[17,546],[14,552],[51,557],
        [121,516],[132,517],[142,521],[151,526],[119,534],[121,536],[142,535],[145,536],
        [157,534],[162,541],[126,557],[132,559],[144,573],[151,573],
        [40,597],[61,594],[69,598],[77,609],[94,608],[109,589],[118,597],[125,599]
    ];

    function plan() {
        const floor = [], wood = [], colonies = [];
        for (const [tx, ty, foliage] of trees) {
            const x = tx * tile + 8, y = (ty + 1) * tile;
            const seed = (tx * 13 + ty * 31) % 17;
            const side = seed % 2 ? 1 : -1;
            floor.push({sprite:leaves, x, y:y + 4, side});
            const sprite = foliage === autumn ? maple : foliage === blossom ? lilacOak : seed % 2 ? oak : knot;
            wood.push({sprite, x, y, side});
            if (seed % 4) colonies.push({sprite:seed < 8 ? cyan : lilac, x:x + side * 13, y:y + 6, side});
        }
        for (const [x, y] of banks) {
            floor.push({sprite:reed, x:x * tile + 8, y:y * tile + 14, side:x % 2 ? -1 : 1});
        }
        for (const [x, y] of undergrowth) {
            const side = (x + y) % 2 ? 1 : -1;
            floor.push({sprite:(x + y) % 5 ? fern : dryFern, x:x * tile + 8, y:y * tile + 12, side});
        }
        for (const [x, y] of hollows) {
            wood.push({sprite:hollow, x:x * tile + 8, y:y * tile + 8, side:1});
        }
        // Briarberry Covert, from the left bank through four water cells. The
        // real bridge south of this log remains the only walkable crossing.
        wood.push({sprite:fallen, x:83 * tile, y:23 * tile + 8, side:1});
        return {scenery:floor.concat(wood), colonies};
    }

    class BurrwoodWoodland {
        static art = art;
        constructor(gpu) {
            this.gpu = gpu;
        }

        stamp(sprite, x, y, side = 1, alpha = 1, layer = 'actors') {
            if (!(alpha > 0)) return;
            const {gpu} = this;
            const [sx,sy,w,h,ax,ay] = sprite;
            const dx = Math.round(x) + this.ox - side * ax;
            const dy = Math.round(y) + this.oy - ay;
            const left = side < 0 ? dx - w : dx;
            if (left >= gpu.width || dy >= gpu.height || left + w <= 0 || dy + h <= 0) return;
            this.sheet ??= atlas(gpu.device);
            gpu.draw(layer, this.sheet, sx, sy, w, h, dx, dy, side * w, h, {alpha});
        }

        draw(frame, simulation) {
            const {view, mapId, scene, lightOptions, weather} = frame;
            if (mapId !== 'burrwood' || scene?.weatherExposure !== 'outdoor' ||
                view.ambienceEnabled === false || lightOptions?.ambience === false) return;
            this.ox = Math.round(-view.cameraX);
            this.oy = Math.round(-view.cameraY);
            const snow = Math.max(view.snowDepth || 0, weather?.snow || 0);
            const wet = snow > .05 ? 0 : clamp(Math.max(view.groundWeather?.wet || 0,
                (view.rain || 0) * 1.6, simulation?.clearing ? 1 : 0));
            const time = view.reducedMotion ? 0 : view.parallaxTime / 1000;
            const dark = clamp((.42 - (view.daylight ?? 1)) * 4);
            this.sites ??= plan();
            for (const {sprite, x, y, side} of this.sites.scenery) {
                this.stamp(sprite, x, y, side, sprite === leaves ? .63 : 1);
            }
            if (wet) {
                for (const {sprite, x, y, side} of this.sites.colonies) {
                    this.stamp(sprite, x, y, side, clamp(wet * 2 - (x % 5) * .17));
                }
            }
            for (const [x, y, rx, ry] of rings) {
                this.ring(x * tile + 8, y * tile + 8, rx, ry, time, wet * dark);
            }
            if (dark && snow < .05 && simulation?.effects?.fireflies !== false) {
                for (const site of hollows) {
                    const [x,y] = site;
                    if (site===fireflyHollow) this.hollowScene(view,dark);
                    else this.flies(x*tile+8,y*tile+8,time,dark);
                }
            }
        }

        hollowScene(view,dark=1) {
            const x = fireflyHollow[0]*tile+8, y = fireflyHollow[1]*tile+8;
            this.ox = Math.round(-view.cameraX);
            this.oy = Math.round(-view.cameraY);
            if (!this.visible(x,y,54)) return;
            if (!view.momentSimulation && view.momentsActive) this.stamp(hollow,x,y);
            this.flies(x,y,view.reducedMotion ? 0 : view.parallaxTime/1000,dark);
            if (view.photoSubjects && view.sceneId===1 && dark>.5) {
                view.momentSubject = {id:'hollow',x:x+6,y:y-9,width:68,height:48};
            }
        }

        visible(x, y, radius) {
            return x + this.ox + radius >= 0 && y + this.oy + radius >= 0 &&
                x + this.ox - radius < this.gpu.width && y + this.oy - radius < this.gpu.height;
        }

        ring(x, y, rx, ry, time, glow) {
            if (!this.visible(x, y, rx + 18)) return;
            for (let i = 0; i < 10; i++) {
                const a = i * Math.PI / 5 + .07 * Math.sin(i * 3);
                const u = x + Math.cos(a) * rx, v = y + Math.sin(a) * ry;
                const sprite = i % 3 ? small : large;
                const light = glow * (.85 + .15 * Math.sin(time * 1.9 - a));
                this.stamp(sprite, u, v, 1, 1 - .5 * light);
                if (light) this.stamp(dew, u, v - (sprite === large ? 6 : 4), 1, light, 'surfaceLights');
            }
        }

        flies(x, y, time, dark) {
            if (!this.visible(x, y, 56)) return;
            for (let i = 0; i < 6; i++) {
                const phase = i * 2.4 + x * .03;
                const t = time * (.46 + i * .04) + phase;
                const u = x + 17 + Math.cos(t) * 13 + Math.sin(2.7 * t) * 7;
                const v = y - 15 + Math.sin(t * 1.6) * 10 + Math.cos(phase) * 7;
                const pulse = .68 + .32 * Math.sin(time * 2.9 + phase);
                this.stamp(firefly, u, v, 1, dark * pulse, 'surfaceLights');
            }
        }

        destroy() {
            this.sheet?.destroy();
            this.sheet = null;
        }
    }

    root.BurrwoodWoodland = BurrwoodWoodland;
})(self);
