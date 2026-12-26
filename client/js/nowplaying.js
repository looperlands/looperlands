define(function () {
    // Compressed filenames predate the player. Keep display names out of the audio paths.
    const titles = {
        relayfactory: 'The Seventh Second', relaylabs: 'Borrowed Memory', relayeast: 'Patrol Pattern',
        burrwoodpostmark: 'First Post', burrwoodbramble: 'Two Hares Ahead', burrwoodcogs: 'Cogs and Catkins',
        burrwoodwillow: 'The Willow Line', burrwoodsupper: 'One More Chair', burrwoodkites: 'Paper on the Wind',
        burrwoodthermal: 'Catch a Thermal', burrwoodmirror: 'Sky Beneath Our Feet', burrwoodshift: 'The Night Shift',
        burrwoodspores: 'Under the Glowcaps', burrwoodvelvet: 'Velvet and Wax', burrwoodprism: 'Chorus in the Stone',
        burrwoodkiln: 'The Furnace Crown', burrwoodunsent: 'The Unsent',
        burrwoodpost: 'Post', burrwoodgrove: 'Grove', burrwoodmill: 'Mill', burrwoodcanopy: 'Canopy',
        burrwoodunder: 'Underground', burrwoodhearth: 'Hearth', burrwoodflight: 'Flight',
        fluteguitar: 'Flute & Guitar', lavaland: 'Lava Land', oafortressboss: 'Fortress Boss',
        oasnowcon: 'Snowcon', oanightharrow: 'Night Harrow', oainsidecastle: 'Inside Castle',
        oaglacialord: 'Glacial Lord', oaforesttown: 'Forest Town', oasnowthaven: 'Snowthaven',
        oaporttown: 'Port Town', oaseacombat: 'Sea Combat', oaforestboss: 'Forest Boss',
        taikotown: 'Taiko Town', taikocity: 'Taiko City', taikotrain: 'Taiko Train',
        cobsfarmmain: "Cob’s Farm", cobdungeon: 'Dungeon', cobspookyforest: 'Spooky Forest',
        cobactionadventure: 'Action Adventure', cobsnuggles: 'Snuggles', cobbasicfishing: 'Basic Fishing',
        cobreggae: 'Reggae', duckvilleaoe: 'Duckville AOE', duckvillefly: 'Duckville Fly',
        pillowfight: 'Pillow Fight', dreamstroll: 'Dream Stroll', steeldrums: 'Steel Drums', mib: 'MIB',
        bitbeats: 'Bit Beats', elevatormusic: 'Elevator Music', watertheme: 'Water Theme',
        classychristmas: 'Classy Christmas', funkychristmas: 'Funky Christmas', beesinthegarden: 'Bees in the Garden',
        treeforest: 'Tree Forest', clowncircus: 'Clown Circus', minecave: 'Mine Cave', pixelparty: 'Pixel Party',
        pixelplayground: 'Pixel Playground', zombietown: 'Zombie Town', battletheme: 'Battle Theme',
        bitcorncornsino: 'Cornsino', bit_sludgeriver: 'Sludge River', bit_portal: 'Bit Portal',
        ROBITSMAIN1: 'Robits', MOONBASES: 'Moon Bases', cclobby: 'Lobby', CCSPOOKY: 'Spooky',
        CCHAUNTEDBOSS: 'Haunted Boss', CCLIBRARY: 'Library', CCMANSION: 'Mansion'
    };
    function title(id) {
        return titles[id] || id.replace(/^oa|^Cob/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2')
            .replace(/^./, c => c.toUpperCase());
    }

    class NowPlaying {
        constructor(root, nextTrack, followArea) {
            this.root = root;
            this.title = root.querySelector('[role=status]');
            this.progress = root.querySelector('.track-progress i');
            this.home = root.querySelector('.track-home');
            this.next = root.querySelector('.track-next');
            root.addEventListener('click', event => {
                // Leave movement and combat keys with the game after a pointer click.
                event.stopPropagation();
                if (event.detail) event.target.closest('button')?.blur();
            });
            this.home.addEventListener('click', followArea);
            this.next.addEventListener('click', nextTrack);
            this.sync = () => {
                const sound = this.sound;
                root.hidden = !sound || sound.paused || !!sound.error;
                const played = sound?.duration ? sound.currentTime / sound.duration : 0;
                this.progress.style.transform = 'scaleX(' + played + ')';
            };
        }

        setTrack(track) {
            const sound = track?.sound;
            if (sound !== this.sound) {
                for (const event of ['playing', 'pause', 'timeupdate', 'error']) {
                    this.sound?.removeEventListener(event, this.sync);
                    sound?.addEventListener(event, this.sync);
                }
                this.sound = sound;
            }
            if (track) {
                this.title.textContent = title(track.name);
                this.home.disabled = track.name === track.queue.theme;
                this.next.hidden = track.queue.tracks.length < 2;
            }
            this.sync();
        }
    }

    return NowPlaying;
});
