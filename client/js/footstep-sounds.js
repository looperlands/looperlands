define(function () {
    'use strict';
    const rate = 22050;
    const surfaces = {
        ground: {weight: .39, grit: .21, rustle: .04},
        rug:    {weight: .23, grit: .05, rustle: .03},
        soil:   {weight: .32, grit: .34, rustle: .10},
        grass:  {weight: .21, grit: .14, rustle: .27},
        sand:   {weight: .13, grit: .38, rustle: .15},
        snow:   {weight: .18, grit: .32, rustle: .29},
        water:  {weight: .12, grit: .19, rustle: .33},
        wood:   {weight: .38, grit: .14, rustle: .05},
        stone:  {weight: .33, grit: .19, rustle: .08}
    };

    function step(context, material) {
        const {weight, grit, rustle} = surfaces[material];
        const buffer = context.createBuffer(1, Math.ceil(rate * .165), rate);
        const data = buffer.getChannelData(0);
        const pitch = 2 * Math.PI * (.91 + Math.random() * .18);
        const roll = .028 + Math.random() * .022;
        const hard = material === 'wood' || material === 'stone';
        const drag = material === 'sand' || material === 'snow' ? 16 : 29;
        let body = 0, scrape = 0, grains = 0;
        for (let i = 0; i < data.length; i++) {
            const t = i / rate, noise = Math.random() * 2 - 1;
            body += .095 * (noise - body);
            scrape += .49 * (noise - scrape);
            // A short heel strike rolls onto the toe. Loose surfaces keep moving
            // after the boot lands, while a solid floor rings very briefly.
            const toe = Math.max(0, t - roll);
            const heel = Math.exp(-t * 54);
            const contact = heel + .55 * Math.min(1, toe * 280) * Math.exp(-toe * 51);
            const scuff = hard ? contact : Math.min(1, t * 43) * Math.exp(-toe * drag);
            grains = Math.random() < .008 ? Math.random() : grains * .985;
            let value = weight * contact * (body * 2.4 + .67 * Math.sin(pitch * t * (128 - 460 * t)));
            value += scuff * (grit * body * 1.8 + rustle * (scrape - body)) * (.65 + grains);
            if (material === 'wood') {
                value += contact * (.23 * Math.sin(pitch * t * 245) + .11 * Math.sin(pitch * t * 407));
            } else if (material === 'stone') {
                value += (.36 * noise + .23 * Math.sin(pitch * t * 920)) * contact * contact;
            } else if (material === 'water') {
                value += .12 * Math.sin(pitch * toe * (260 + 1680 * toe)) * Math.exp(-toe * 36);
            } else if (material === 'snow') {
                value += .4 * (noise - scrape) * grains * scuff;
            }
            data[i] = Math.tanh(value) * Math.min(1, i / 32, (data.length - 1 - i) / 320);
        }
        return buffer;
    }

    return class FootstepSounds {
        constructor() {this.variants = new Map();}
        next(context, surface) {
            const material = Object.hasOwn(surfaces, surface) ? surface : 'ground';
            if (!this.variants.has(material)) this.variants.set(material, []);
            const variants = this.variants.get(material);
            // Fill the bank one stride at a time, then shuffle without immediate repeats.
            if (variants.length < 4) variants.push(step(context, material));
            else {
                const index = Math.floor(Math.random() * (variants.length - 1));
                variants.push(variants.splice(index, 1)[0]);
            }
            return variants[variants.length - 1];
        }
    };
});
