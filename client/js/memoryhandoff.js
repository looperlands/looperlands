define(function () {
    const site = 'https://looperlands.io';
    const limit = 1024 * 1024;
    const prefix = 'looperlands.memory.';
    const loopback = new Set(['localhost', '127.0.0.1']);

    function destination(window) {
        const current = new URL(window.location.href);
        const override = current.searchParams.get('memorySite');
        if (override && loopback.has(current.hostname)) {
            try {
                const local = new URL(override);
                if (loopback.has(local.hostname) && local.origin === override &&
                    ['http:', 'https:'].includes(local.protocol)) return local.origin;
            } catch { /* Leave the production destination unchanged. */ }
        }
        return site;
    }

    function share(window, makePng, report, signal, location) {
        const target = new URL('/player/memories', destination(window));
        const nonce = window.crypto.randomUUID();
        target.searchParams.set('cameraOrigin', window.location.origin);
        target.searchParams.set('cameraDraft', nonce);
        const popup = window.open(target.href, '_blank');
        if (!popup) {
            report('Could not open Memories. Allow pop-ups or use Download PNG.');
            return;
        }
        let sent = false;
        let active = true;
        let timer;
        function stop() {
            active = false;
            window.removeEventListener('message', receive);
            window.clearTimeout(timer);
            signal?.removeEventListener('abort', stop);
        }
        async function receive(event) {
            if (event.source !== popup || event.origin !== target.origin || event.data?.nonce !== nonce) return;
            if (event.data.type === prefix + 'unavailable') {
                stop();
                report('Sharing is not available right now. You can still download the PNG.');
                return;
            }
            if (sent || event.data.type !== prefix + 'ready') return;
            sent = true;
            try {
                const blob = await makePng();
                if (!active || signal?.aborted || popup.closed) return;
                if (!blob || blob.type !== 'image/png' || blob.size > limit) throw new Error();
                popup.postMessage({type: prefix + 'photo', nonce, blob, location}, target.origin);
                stop();
                report('Finish your Memory in the new tab. Nothing has been uploaded.');
            } catch {
                if (!active) return;
                stop();
                report('Could not prepare this photo. Try again or use Download PNG.');
            }
        }
        window.addEventListener('message', receive);
        signal?.addEventListener('abort', stop, {once: true});
        timer = window.setTimeout(() => {
            stop();
            report('Memories did not respond. You can still download the PNG.');
        }, 12_000);
    }

    return Object.freeze({share});
});
