// Loaded only for local comparisons. Only a sampled command encoder is wrapped.
// A single in-flight readback avoids waiting for the GPU or accumulating staging buffers.
(function (root) {
    const passLimit = 32;
    const labels = new Set([
        'ground', 'actors', 'waterFish', 'waterDetails', 'Water surface', 'Lava',
        'Project shadow casters', 'Light pools and glow', 'Lit world',
        'Propagate Burrwood waves', 'Refract Burrwood waves', 'screen', 'ui', 'uiHud'
    ]);

    class GpuProfiler {
        constructor(device) {
            const count = passLimit * 2, size = count * 8;
            this.queries = device.createQuerySet({type:'timestamp', count});
            this.resolve = device.createBuffer({size, usage:GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC});
            this.readback = device.createBuffer({size, usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
            this.next = 0;
        }

        begin(gpu, frame) {
            // Keep normal gameplay and the other four frames out of the timing path.
            if (this.busy || this.next++ % 5) return;
            const passes = [];
            const queries = this.queries;
            gpu.encoder = new Proxy(gpu.encoder, {
                get(encoder, key) {
                    const value = encoder[key];
                    if (key !== 'beginRenderPass' && key !== 'beginComputePass') {
                        return typeof value === 'function' ? value.bind(encoder) : value;
                    }
                    return descriptor => {
                        if (!labels.has(descriptor?.label) || descriptor.timestampWrites || passes.length === passLimit) {
                            return value.call(encoder, descriptor);
                        }
                        const index = 2 * passes.length;
                        passes.push(descriptor.label);
                        return value.call(encoder, {...descriptor, timestampWrites: {
                            querySet: queries, beginningOfPassWriteIndex: index, endOfPassWriteIndex: index + 1
                        }});
                    };
                }
            });
            return () => {
                if (!passes.length) return;
                const count = passes.length * 2;
                gpu.encoder.resolveQuerySet(queries, 0, count, this.resolve, 0);
                gpu.encoder.copyBufferToBuffer(this.resolve, 0, this.readback, 0, count * 8);
                return () => this.collect(passes, frame);
            };
        }

        async collect(passes, frame) {
            this.busy = true;
            try {
                await this.readback.mapAsync(GPUMapMode.READ);
                const stamps = new BigUint64Array(this.readback.getMappedRange());
                const times = {};
                for (let n = 0; n < passes.length; n++) {
                    const start = stamps[2*n], end = stamps[2*n+1];
                    if (end < start) return;
                    const key = passes[n];
                    times[key] = (times[key] || 0) + Number(end - start) / 1e6;
                }
                // Messages are structured clones. Results arriving after the worker
                // sends this frame's sample batch cannot leak into a later batch.
                frame.passes = times;
            } catch {
                // A failed map is a missing sample, never a renderer failure.
            } finally {
                this.readback.unmap();
                this.busy = false;
            }
        }
    }
    root.GpuProfiler = GpuProfiler;
})(self);
