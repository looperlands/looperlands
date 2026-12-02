/* Each visit takes at most one seat. Dropping the socket releases it immediately. */
window.poolConnection = function (onEvent) {
    let socket, generation = 0;
    function leave() {
        generation++;
        if (socket) {
            socket.removeAllListeners();
            socket.disconnect();
            socket = null;
        }
    }
    async function join(name) {
        leave();
        const attempt = generation;
        onEvent('joining');
        try {
            const {io} = await import('/socket.io/socket.io.esm.min.js');
            if (attempt !== generation) return;
            socket = io('/pocketpool', {auth:{name}, autoConnect:false, reconnection:false, forceNew:true, timeout:6000});
            for (const type of ['waiting', 'table', 'aim', 'shot', 'rematch-offer', 'chat', 'chat-delay']) {
                socket.on(type, payload => onEvent(type, payload));
            }
            function unavailable(reason) { leave(); onEvent(reason); }
            socket.on('table-full', () => unavailable('full'));
            socket.on('disconnect', () => unavailable('offline'));
            socket.on('connect_error', () => unavailable('offline'));
            socket.connect();
        } catch {
            if (attempt === generation) { leave(); onEvent('offline'); }
        }
    }
    window.addEventListener('pagehide', leave);
    return {join, leave, send(type, data) {socket?.emit(type, data);}};
};
