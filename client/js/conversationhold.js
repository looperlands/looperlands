define(function () {
    class ListeningHold {
        constructor(view) {this.view = view; this.npc = null; this.timer = null;}
        start(npc) {
            if (this.npc !== npc) {this.stop(); this.npc = npc;}
            if (!this.timer) {
                this.view.listen(npc, true);
                this.timer = setInterval(() => {
                    if (!this.view.nearby(npc)) {
                        this.stop();
                        this.view.leave(npc);
                    } else this.view.listen(npc, true);
                }, 4000);
            }
            // Replacing a line can destroy its bubble after the next line has taken over.
            const release = () => {if (this.release === release) this.stop();};
            this.release = release;
            return release;
        }
        stop() {
            if (this.timer) clearInterval(this.timer);
            this.release = null;
            this.timer = null;
            if (this.npc !== null) this.view.listen(this.npc, false);
            this.npc = null;
        }
    }
    return ListeningHold;
});
