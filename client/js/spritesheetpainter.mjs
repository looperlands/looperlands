export class SpriteSheetPainter {
    constructor(load = async image => {
        const response=await fetch(image);
        if(!response.ok)throw new Error('Sprite sheet could not load: '+image);
        return createImageBitmap(await response.blob());
    }) {this.load=load;this.images=new Map();this.bytes=0;}
    // Sample the painted part of a moving sprite, not the transparent margins
    // of its animation path. Only interactive frames need a footprint.
    footprint(entry, sprite, sx, sy) {
        const {frameWidth: width, frameHeight: height} = sprite;
        // A downsampled mask can lose a duckling's beak at the water's edge.
        const swim = sprite.avoid === 'swim';
        const key = [width, height, sx, sy, swim].join(',');
        const masks = entry.masks ||= new Map();
        if (masks.has(key)) return masks.get(key);
        const w = Math.min(swim ? 160 : 48, width), h = Math.min(swim ? 96 : 48, height);
        const canvas = new OffscreenCanvas(w, h);
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        ctx.drawImage(entry.image, sx, sy, width, height, 0, 0, w, h);
        const {data} = ctx.getImageData(0, 0, w, h);
        const points = [];
        for (let i = 0; i < w * h; i++) {
            if (data[i * 4 + 3] >= 128) points.push((i % w + .5) * width / w, (Math.floor(i / w) + .5) * height / h);
        }
        masks.set(key, points);
        return points;
    }

    draw(ctx,sprite,time,x,y,scale,place) {
        const key=sprite.image;
        let entry=this.images.get(key);
        if(!entry) {
            entry={};this.images.set(key,entry);
            this.load(key).then(image=>{
                entry.image=image;this.bytes+=image.width*image.height*4;
                // Keep decoded artwork bounded across map transitions.
                for(const [id,old] of this.images) {
                    if(this.bytes<=32*1024*1024)break;
                    if(id===key || !old.image)continue;
                    this.bytes-=old.image.width*old.image.height*4;old.image.close?.();this.images.delete(id);
                }
            }).catch(error=>{entry.error=error;console.warn('Custom effect:',error.message);});
            return false;
        }
        if(!entry.image)return false;
        this.images.delete(key);this.images.set(key,entry);
        const frame=Math.min(sprite.frames-1,Math.floor(Math.max(0,time)*sprite.fps/1000));
        const width=sprite.frameWidth,height=sprite.frameHeight;
        const sx = (frame % sprite.columns) * width, sy = Math.floor(frame / sprite.columns) * height;
        const left = Math.round(x - width * scale / 2), top = Math.round(y - height * scale);
        const ahead = place && sprite.avoid === 'swim' ? offset => {
            const next = (frame + offset) % sprite.frames;
            return this.footprint(entry, sprite, next % sprite.columns * width, Math.floor(next / sprite.columns) * height);
        } : undefined;
        const moved = place?.(this.footprint(entry, sprite, sx, sy), left, top, ahead);
        ctx.imageSmoothingEnabled=false;
        ctx.drawImage(entry.image,sx,sy,width,height,
            moved?.left ?? left,moved?.top ?? top,Math.round(width*scale),Math.round(height*scale));
        return true;
    }
}
