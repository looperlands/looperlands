define(['jquery', 'mapnames', 'dailyplaycelebration'], function ($, mapNames, DailyPlayCelebration) {
    function node(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined && text !== null) element.textContent = String(text);
        return element;
    }
    function button(text, action, primary) {
        const element = node('button', primary ? 'ev-primary' : 'ev-button', text);
        element.type = 'button'; element.addEventListener('click', action);
        return element;
    }
    function visibleEvents(events, map, now) {
        return events.filter(event => event.isCompetition !== false && event.status === 'live' && (event.allMaps === true || (Array.isArray(event.maps) && event.maps.includes(map))) && Date.parse(event.startsAt) <= now && Date.parse(event.endsAt) > now);
    }
    function safeDetailsUrl(base, path) {
        try {
            const url = new URL(base);
            if (!['https:', 'http:'].includes(url.protocol) || !/^\/events\/[a-f\d-]{36}$/i.test(path)) return null;
            url.pathname = path; url.search = ''; url.hash = '';
            return url.href;
        } catch (error) {return null;}
    }
    function selectionLabel(value, all) {
        return (Array.isArray(value) ? value : [value]).map(entry => entry === '*' ? all : entry).join(', ');
    }
    const eventArt = {fishing: 'fish', kill: 'hunt', pvp: 'hunt', tile: 'farm', loot: 'loot', playtime: 'time', activeDays: 'time'};

    function emblem(art) {
        const icon = node('span', 'ev-emblem ev-art-'+art);
        icon.setAttribute('aria-hidden', 'true');
        return icon;
    }

    function ruleDetails(rule, compact = false) {
        if (rule.type === 'fishing') {
            const targets = Array.isArray(rule.target) ? rule.target : [rule.target];
            const speciesOnly = targets.every(target => target !== '*' && !target.startsWith('rarity:'));
            const target = compact && speciesOnly && targets.length > 3
                ? targets.length + ' selected fish species'
                : rule.targetLabel || selectionLabel(rule.target, 'All fish');
            return {target: target + (rule.lake && rule.lake !== '*' ? ' · ' + rule.lake : ''), unit: rule.measurement === 'quantity' ? 'fish' : 'catch'};
        }
        const target = rule.targetLabel || selectionLabel(rule.target, 'All targets');
        const activity = {kill: 'Defeat', loot: 'Collect', pvp: 'PvP victories', playtime: 'Active playtime', activeDays: 'Active days', tile: selectionLabel(rule.stage || '*', 'Tile actions')}[rule.type] || rule.type;
        const unit = rule.type === 'activeDays' ? 'active day' : rule.measurement === 'activeSeconds' ? 'active second' : rule.measurement === 'quantity' ? 'item' : 'action';
        const label = activity + (rule.type === 'playtime' || rule.type === 'activeDays' ? '' : ' · ' + target) + (rule.action && rule.action !== '*' ? ' · ' + selectionLabel(rule.action, 'Any tile action') : '');
        return {target: label, unit};
    }

    function ruleLabel(rule, compact = false) {
        const {target, unit} = ruleDetails(rule, compact);
        return target + ' — ' + rule.points + (rule.points === 1 ? ' point per ' : ' points per ') + unit;
    }

    function scoringRules(rules, compact = false) {
        const list = node('ul', 'ev-rules');
        list.setAttribute('aria-label', 'Scoring rules');
        for (const rule of rules) {
            const {target, unit} = ruleDetails(rule, compact);
            const row = node('li', 'ev-rule');
            row.setAttribute('aria-label', ruleLabel(rule, compact));
            const lens = node('span', 'ev-rule-name', target);
            const targets = Array.isArray(rule.target) ? rule.target : [rule.target];
            if (rule.type === 'fishing' && targets.includes('rarity:legendary')) lens.classList.add('ev-legendary');
            const points = node('span', 'ev-rule-points');
            points.append(node('strong', '', '+'+rule.points), node('small', '', 'per '+unit));
            row.append(lens, points);
            list.append(row);
        }
        return list;
    }

    class EventBoard {
        constructor(app) {
            this.app = app; this.live = []; this.events = []; this.offset = 0;
            this.dailyPlay = null; this.dailyReward = new DailyPlayCelebration(app);
            this.tab = 'upcoming'; this.selected = null; this.panelRun = null;
            this.opened = false; this.minimized = false; this.pending = false; this.joining = false;
            this.lastLive = 0; this.lastBoard = 0; this.mapId = null; this.disabled = false;
            this.root = node('div', 'game-events');
            this.board = node('section', 'ev-board'); this.board.hidden = true;
            this.board.setAttribute('role', 'dialog'); this.board.setAttribute('aria-modal', 'true'); this.board.setAttribute('aria-label', 'Town event board');
            this.panel = node('aside', 'ev-live'); this.panel.hidden = true; this.panel.setAttribute('aria-label', 'Active event standings');
            this.root.append(this.board, this.panel); document.body.append(this.root);
            this.root.addEventListener('click', event => event.stopPropagation());
            document.addEventListener('keydown', event => this.keyboard(event), true);
            this.timer = setInterval(() => this.tick(), 1000);
        }

        nearBoard() {
            const game = this.app.game, player = game.player;
            return !!player && (game.map?.eventBoards || []).some(board => Math.max(board.x - player.gridX, 0, player.gridX - board.x - board.w + 1) + Math.max(board.y - player.gridY, 0, player.gridY - board.y - board.h + 1) <= 1);
        }

        now() {return Date.now() + this.offset;}

        tick() {
            const game = this.app.game;
            if (this.disabled || game.beachWaves?.active || !game.started || !game.client?.connection?.connected || game.player?.isDead) {
                this.dailyReward?.hide();
                this.panel.hidden = true; if (this.opened) this.close(); return;
            }
            if (this.mapId !== game.mapId) {
                this.mapId = game.mapId; this.live = []; this.lastLive = 0; this.panelRun = null;
                if (this.opened) this.close();
            }
            if (this.opened && !this.nearBoard()) this.close();
            if (this.dailyPlay && this.now() >= Date.parse(this.dailyPlay.resetsAt)) {this.dailyPlay = null; this.lastLive = 0;}
            this.live = visibleEvents(this.live, game.mapId, this.now());
            this.renderPanel();
            this.dailyReward?.considerPinballRecord(this.opened || this.app.pointsStore?.opened);
            this.dailyReward?.consider(this.dailyPlay, this.opened || this.app.pointsStore?.opened);
            this.dailyReward?.considerObjectives(this.app.pointsStore?.progressSession===this.app.sessionId ? this.app.pointsStore?.progress : null, this.opened || this.app.pointsStore?.opened);
            if (!this.pending && Date.now() - this.lastLive >= 15000) this.loadLive();
            if (this.opened && !this.joining && Date.now() - this.lastBoard >= 15000) this.loadBoard();
        }

        async loadLive() {
            this.pending = true; this.lastLive = Date.now(); const map = this.app.game.mapId;
            try {
                const response = await axios.get('/session/' + encodeURIComponent(this.app.sessionId) + '/events/live');
                if (this.disabled || this.app.game.mapId !== map) return;
                this.offset = Date.parse(response.data.serverTime) - Date.now();
                if (!Number.isFinite(this.offset)) this.offset = 0;
                this.website = response.data.websiteUrl;
                this.dailyPlay = response.data.dailyPlay || null;
                this.live = visibleEvents(response.data.events || [], map, this.now());
                this.renderPanel();
            } catch (error) {
                // A stale score is not presented as current after a failed refresh.
                this.live = []; this.dailyPlay = null; this.renderPanel();
            } finally {this.pending = false;}
        }

        async open() {
            if (!this.nearBoard()) return;
            this.opener = document.activeElement; this.opened = true; this.confirming = null; this.error = null; this.notice = null;
            this.app.hideChat(); this.app.game.keyboardHandler?.handleBlur?.();
            this.board.hidden = false; this.root.classList.add('ev-open'); this.renderBoard('Loading events…'); this.board.querySelector('button')?.focus();
            await this.loadBoard();
        }

        close() {
            this.opened = false; this.board.hidden = true; this.root.classList.remove('ev-open'); this.confirming = null;
            this.opener?.focus?.(); this.opener = null;
        }

        async loadBoard() {
            this.lastBoard = Date.now();
            try {
                const response = await axios.get('/session/' + encodeURIComponent(this.app.sessionId) + '/events');
                if (!this.opened || !this.nearBoard()) return;
                this.website = response.data.websiteUrl;
                this.dailyPlay = response.data.dailyPlay || null;
                this.offset = Date.parse(response.data.serverTime) - Date.now();
                if (!Number.isFinite(this.offset)) this.offset = 0;
                this.events = (response.data.events || []).filter(event => Date.parse(event.endsAt) > this.now());
                if (this.confirming) {
                    const pending = this.events.find(event => event.runId === this.confirming);
                    if (!pending || !(this.action === 'join' ? pending.canJoin : pending.canWithdraw)) {
                        this.confirming = null; this.accepted = false;
                    }
                }
                this.error = null; this.renderBoard();
            } catch (error) {
                if (!this.opened) return;
                this.error = error.response?.data?.error || 'Events are temporarily unavailable.';
                this.renderBoard();
            }
        }

        keyboard(event) {
            if (!this.opened && !this.root.contains(event.target)) return;
            if (event.key === 'Escape') {event.preventDefault(); this.close();}
            if (this.opened && event.key === 'Tab') {
                const controls = Array.from(this.board.querySelectorAll('button,a,input,select,summary')).filter(control => !control.disabled && !control.hidden);
                const first = controls[0], last = controls[controls.length - 1];
                if (event.shiftKey && document.activeElement === first) {event.preventDefault(); last?.focus();}
                else if (!event.shiftKey && document.activeElement === last) {event.preventDefault(); first?.focus();}
            }
            // Prevent game/chat shortcuts; preserve native button, input and Tab behavior.
            event.stopImmediatePropagation();
        }

        detailsLink(event, text) {
            const url = safeDetailsUrl(this.website, event.detailsPath);
            if (!url) return null;
            const link = node('a', 'ev-button', text); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
            return link;
        }

        renderBoard(message) {
            const focusKey = this.board.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
            const scroll = this.board.querySelector('.ev-content')?.scrollTop || 0;
            const expandedRun = this.board.querySelector('.ev-scoring-details[open]')?.dataset.run;
            this.board.replaceChildren();
            const header = node('header', 'ev-header'); const title = node('div', 'ev-heading'); title.append(emblem('board'), node('h2', '', 'Event board'));
            const close = button('×', () => this.close()); close.setAttribute('aria-label', 'Close event board'); close.dataset.focus = 'close'; header.append(title, close); this.board.append(header);
            if (!this.dailyPlay && this.tab === 'daily') this.tab = 'upcoming';
            const tabs = node('nav', 'ev-tabs'); tabs.setAttribute('aria-label', 'Event lists');
            for (const [id, label] of [['upcoming', 'Coming up'], ['live', 'Live now'], ['mine', 'My events']]) {
                const tab = button(label, () => {this.tab = id; this.selected = null; this.confirming = null; this.renderBoard(); this.board.querySelector('[data-focus="tab-'+id+'"]')?.focus();});
                tab.classList.toggle('ev-selected', this.tab === id); tab.setAttribute('aria-pressed', String(this.tab === id)); tab.dataset.focus = 'tab-'+id; tabs.append(tab);
            }
            if (this.dailyPlay) {
                const daily = button('', () => {this.tab = 'daily'; this.confirming = null; this.renderBoard(); this.board.querySelector('[data-focus="tab-daily"]')?.focus();});
                daily.className = 'ev-daily-tab'+(this.tab === 'daily' ? ' ev-selected' : '');
                daily.dataset.focus = 'tab-daily'; daily.setAttribute('aria-pressed', String(this.tab === 'daily'));
                daily.append(node('span', '', 'Daily play'), node('span', 'ev-tab-points', this.dailyPlay.points+' pts'));
                tabs.append(daily);
            }
            this.board.append(tabs);
            if (this.tab === 'daily' && !message && !this.error) {
                const content = node('div', 'ev-content ev-daily-content'); content.append(this.renderDailyPlay()); this.board.append(content);
                content.scrollTop = scroll;
                if (focusKey) Array.from(this.board.querySelectorAll('[data-focus]')).find(control => control.dataset.focus === focusKey)?.focus();
                return;
            }
            if (message || this.error) {const status = node('div', 'ev-empty', message || this.error); status.setAttribute('role', this.error ? 'alert' : 'status'); this.board.append(status); if (this.error) status.append(button('Try again', () => this.loadBoard())); this.board.querySelector('[data-focus="close"]')?.focus(); return;}
            const events = this.events.filter(event => Date.parse(event.endsAt) > this.now() && (this.tab === 'mine' ? event.signedUp : this.tab === 'live' ? Date.parse(event.startsAt) <= this.now() : Date.parse(event.startsAt) > this.now()));
            const body = node('div', 'ev-body'); const list = node('aside', 'ev-list'); list.setAttribute('aria-label', 'Choose an event');
            const selected = events.find(event => event.runId === this.selected) || events[0]; this.selected = selected?.runId || null;
            for (const event of events) {
                const choice = button('', () => {this.selected = event.runId; this.confirming = null; this.notice = null; this.renderBoard(); this.board.querySelector('[data-focus="event-'+event.runId+'"]')?.focus();});
                choice.className = 'ev-event'+(event === selected ? ' ev-selected' : ''); choice.dataset.focus = 'event-'+event.runId;
                choice.setAttribute('aria-pressed', String(event === selected));
                const caption = node('span', 'ev-event-caption');
                caption.append(node('strong', '', event.name), node('small', '', this.maps(event)), node('small', 'ev-status'+(event.status === 'live' ? ' ev-status-live' : ''), event.signedUp ? 'Signed up' : event.status === 'live' ? 'Live now' : this.date(event.startsAt)));
                choice.append(emblem(eventArt[event.rules?.[0]?.type] || 'board'), caption);
                list.append(choice);
            }
            if (!events.length) list.append(node('p', 'ev-empty', this.tab === 'mine' ? 'No sign-ups yet.' : 'No events to show here.'));
            body.append(list); this.board.append(body);
            if (selected) body.append(this.renderDetails(selected));
            else {const empty = node('section', 'ev-empty'); empty.append(node('h3', '', this.tab === 'mine' ? 'Your next adventure awaits' : 'More adventures on the way'), node('p', '', this.tab === 'mine' ? 'Choose an upcoming event to sign up.' : 'Check the town board again later.')); body.append(empty);}
            const scoringDetails = this.board.querySelector('.ev-scoring-details');
            if (scoringDetails && scoringDetails.dataset.run === expandedRun) scoringDetails.open = true;
            const content = this.board.querySelector('.ev-content'); if (content) content.scrollTop = scroll;
            if (focusKey) Array.from(this.board.querySelectorAll('[data-focus]')).find(control => control.dataset.focus === focusKey)?.focus();
        }

        date(value) {return new Date(value).toLocaleString([], {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});}
        maps(event) {return event.allMaps === true ? 'All maps' : event.maps.map(map => mapNames[map] || map).join(', ') || (event.isCompetition === false ? 'Location to be announced' : 'All maps');}

        renderDetails(event) {
            const detail = node('section', 'ev-detail'); const content = node('div', 'ev-content');
            const hero = node('div', 'ev-hero');
            const heading = node('div', 'ev-hero-heading');
            heading.append(node('h3', 'ev-title', event.name), node('span', 'ev-status'+(event.status === 'live' ? ' ev-status-live' : ''), event.status === 'live' ? 'Live now' : 'Coming up'));
            hero.append(heading, emblem(eventArt[event.rules?.[0]?.type] || 'board'));
            content.append(hero, node('p', 'ev-description', event.description));
            const facts = node('dl', 'ev-facts');
            for (const [label, value] of [['When', this.date(event.startsAt)+' – '+this.date(event.endsAt)], ['Where', this.maps(event)+(event.locationDescription ? ' · '+event.locationDescription : '')], ['Format', event.isCompetition === false ? 'Community event' : (event.groupBy === 'wallet' ? 'Per player' : 'Per Looper')+' · '+(event.teams.length ? 'Teams' : 'Solo')]]) {const fact = node('div'); fact.append(node('dt', '', label), node('dd', '', value)); facts.append(fact);} content.append(facts);
            if (event.isCompetition === false) {
                content.append(node('p', 'ev-muted', 'See the event description for attendance, prizes and RSVP instructions.'));
                detail.append(content);
                const footer = node('footer', 'ev-footer');
                footer.append(node('small', '', 'Community event · In-game scoring and sign-up are not configured.'));
                detail.append(footer);
                return detail;
            }
            if (event.signedUp) {const team = event.teams.find(team => team.id === event.teamId); content.append(node('p', 'ev-success', 'You’re signed up.'+(team ? ' Team: '+team.name+'.' : event.teams.length ? ' Your organizer will assign your team.' : '')));}
            content.append(node('h4', '', 'How to score'), scoringRules(event.rules));
            content.append(node('p', 'ev-muted', event.scoringMaps.length ? 'Only activity on these maps counts: '+event.scoringMaps.map(map => mapNames[map] || map).join(', ')+'.' : 'Qualifying activity counts across all maps.'));
            if (event.dailyCap || event.milestone || event.communityGoal) content.append(node('p', 'ev-muted', [event.dailyCap ? 'Daily cap: '+event.dailyCap+' points (UTC)' : null, event.milestone ? 'Milestone: '+event.milestone+' points' : null, event.communityGoal ? 'Community goal: '+event.communityScore+' / '+event.communityGoal : null].filter(Boolean).join(' · ')));
            if (event.teams.length) {content.append(node('h4', '', 'Teams & sign-up'), node('p', '', event.assignment === 'manual' ? 'Sign up now. The organizer assigns your team before the round starts.' : 'You are assigned to the smaller team when you sign up.')); const teams = node('div', 'ev-teams'); for (const team of event.teams) {const chip = node('span', '', team.name); if (/^#[a-f\d]{6}$/i.test(team.color)) chip.style.borderColor = team.color; teams.append(chip);} content.append(teams);}
            if (event.equipment) {const equipment = event.equipment; content.append(node('h4', '', 'Equipment & levels'), node('p', '', [equipment.teamEquipment ? 'Equipment is assigned by team.' : equipment.sharedEquipment ? 'Event equipment is available to every signed-up player.' : null, equipment.avatarAvailable ? 'An event avatar is available.' : null, equipment.weaponAvailable ? 'An event weapon is available.' : null, equipment.avatarLevel ? 'Avatar level '+equipment.avatarLevel+'.' : null, equipment.weaponLevel ? 'Weapon level '+equipment.weaponLevel+'.' : null, 'Applies during the round on its linked maps. Your normal levels return outside the event.'].filter(Boolean).join(' ')));}
            content.append(node('h4', '', 'Prizes')); if (!event.prizes.length) content.append(node('p', 'ev-muted', 'No prizes configured.'));
            for (const prize of event.prizes) {const reward = node('p', 'ev-reward'); reward.append(node('strong', '', prize.label), node('span', '', (prize.awardTo === 'winningTeam' ? 'Winning team contributors' : prize.awardTo === 'milestone' ? 'Milestone achievers' : 'Rank '+prize.rankFrom+(prize.rankTo !== prize.rankFrom ? '–'+prize.rankTo : ''))+' · '+(prize.delivery === 'inventory' ? prize.quantity+' × '+(prize.itemLabel || prize.item)+' · Automatic in-game delivery after finalization' : 'Delivered manually by the organizer'))); content.append(reward);}
            const scoringDetails = node('details', 'ev-scoring-details'); scoringDetails.dataset.run = event.runId;
            const summary = node('summary', '', 'Scoring & result details'); summary.dataset.focus = 'scoring-details'; scoringDetails.append(summary);
            scoringDetails.append(node('p', 'ev-muted', (event.registrationRequired ? 'Only activity after sign-up counts. ' : 'No sign-up needed; qualifying activity counts automatically. ')+(event.groupBy === 'wallet' ? 'One score across your Loopers. ' : 'Each Looper has its own score. ')+'Ties use the last scoring time, then participant ID. Results can finalize after '+Math.ceil(event.graceSeconds/60)+' minutes for queued activity.')); content.append(scoringDetails);
            if (event.status === 'live') {content.append(node('h4', '', 'Live standings')); this.standings(content, event);}
            const confirm = this.confirming === event.runId;
            if (confirm) {const confirmation = node('div', 'ev-confirm'); confirmation.append(node('h4', '', this.action === 'withdraw' ? 'Withdraw from this round?' : 'Join '+event.name+'?')); const label = node('label'); const check = node('input'); check.type = 'checkbox'; check.checked = !!this.accepted; check.dataset.focus = 'accept'; check.addEventListener('change', () => {this.accepted = check.checked; const submit = detail.querySelector('[data-focus="submit"]'); if (submit) submit.disabled = !this.accepted || this.joining;}); label.append(check, node('span', '', this.action === 'withdraw' ? 'Remove my entry and team assignment for this round.' : 'I’ve read the competition rules and want to take part.')); confirmation.append(label); content.append(confirmation);}
            detail.append(content); const footer = node('footer', 'ev-footer'); footer.append(node('small', '', this.notice || (event.registrationRequired ? event.participants+' signed up · All sign-up times are for this round.' : 'No sign-up needed. Play to take part.')));
            footer.querySelector('small')?.setAttribute('role', 'status');
            if (confirm) {footer.append(button('Back', () => {this.confirming = null; this.renderBoard(); this.board.querySelector('[data-focus="signup"]')?.focus();})); const submit = button(this.joining ? 'Saving…' : this.action === 'withdraw' ? 'Withdraw' : 'Confirm sign-up', () => this.register(event), true); submit.disabled = !this.accepted || this.joining; submit.dataset.focus = 'submit'; footer.append(submit);}
            else if (event.canJoin || event.canWithdraw) {const action = event.canJoin ? 'join' : 'withdraw'; const trigger = button(action === 'join' ? 'Sign up for event' : 'Withdraw sign-up', () => {this.confirming = event.runId; this.action = action; this.accepted = false; this.renderBoard(); this.board.querySelector('[data-focus="accept"]')?.focus();}, action === 'join'); trigger.dataset.focus = 'signup'; footer.append(trigger);}
            else if (event.registrationRequired && !event.signedUp) footer.append(node('strong', 'ev-muted', 'Sign-ups closed'));
            const link = this.detailsLink(event, 'Full event page'); if (link && !confirm) footer.append(link); detail.append(footer); return detail;
        }

        async register(event) {
            if (!this.accepted || this.joining || !this.nearBoard()) return;
            const action = this.action;
            this.joining = true; this.notice = null; this.renderBoard();
            try {await axios.post('/session/'+encodeURIComponent(this.app.sessionId)+'/events/'+event.id+'/'+event.runId+'/'+action, {confirmed: true}); if (this.confirming === event.runId) this.confirming = null; this.notice = action === 'withdraw' ? 'Your sign-up for '+event.name+' has been withdrawn.' : 'You’re signed up for '+event.name+'.'; await this.loadBoard(); this.lastLive = 0;}
            catch (error) {this.notice = error.response?.data?.error || 'Sign-up could not be confirmed. Refresh the board before trying again.'; await this.loadBoard();}
            finally {this.joining = false; if (this.opened) {this.renderBoard(); (this.board.querySelector('[data-focus="signup"]') || this.board.querySelector('[data-focus="close"]'))?.focus();}}
        }

        standings(container, event) {
            if (event.teams.length) for (const team of event.teams) {const row = node('div', 'ev-row'); row.append(node('strong', '', team.name), node('span', '', team.score+' points')); container.append(row);}
            if (!event.leaderboard.length) container.append(node('p', 'ev-muted', 'No scores yet. Be the first to take part.'));
            for (const player of event.leaderboard) {
                const row = node('div', 'ev-row'+(player.isYou ? ' ev-you' : ''));
                const identity = node('span', 'ev-identity');
                identity.append(node('span', '', '#'+player.rank+' '+(player.ens || player.label)+(player.ens && player.isYou ? ' (You)' : '')));
                if (player.ens && player.title && player.title !== player.ens) identity.append(node('small', 'ev-player-title', player.title));
                row.append(identity, node('strong', '', player.score)); container.append(row);
            }
        }

        renderDailyPlay() {
            const progress = this.dailyPlay;
            const section = node('section', 'ev-daily-play');
            section.setAttribute('aria-label', 'Daily play progress');
            section.append(node('h3', 'ev-title', 'A little adventure, every day'),
                node('p', 'ev-muted', 'Earn points for active days and build your streak.'));
            const today = node('div', 'ev-daily-today'+(progress.checkedInToday ? ' ev-daily-earned' : ''));
            today.append(node('h4', '', progress.checkedInToday ? 'Today counted!' : 'Your next point awaits'),
                node('p', '', progress.checkedInToday
                    ? '+'+progress.todayPoints+' '+(progress.todayPoints === 1 ? 'point' : 'points')+' earned today'
                    : 'Play today to earn 1 point.'));
            if (!progress.checkedInToday) today.append(node('small', '', 'Credit appears after activity syncs.'));
            section.append(today);
            const stats = node('dl', 'ev-daily-stats');
            for (const [label, value] of [['Daily-play points earned', progress.points], ['Active days', progress.activeDays], ['Day streak', progress.streak]]) {
                const stat = node('div'); stat.append(node('dt', '', label), node('dd', '', value)); stats.append(stat);
            }
            section.append(stats);
            const remaining = Math.max(0, progress.nextBonusDay - progress.streak);
            const bonus = node('div', 'ev-daily-bonus');
            bonus.append(node('h4', '', 'Next streak bonus'), node('p', 'ev-gold', '+'+progress.nextBonusPoints+' bonus at day '+progress.nextBonusDay),
                node('p', 'ev-muted', remaining+' more active '+(remaining === 1 ? 'day' : 'days')+' to reach it.'));
            section.append(bonus, node('p', 'ev-daily-reset', 'Daily reset: 00:00 UTC. Earned points stay yours.'));
            section.append(button('Earn more points · daily objectives', () => this.app.pointsStore.open('objectives')));
            return section;
        }

        renderPanel() {
            const events = visibleEvents(this.live, this.app.game.mapId, this.now()); this.panel.hidden = this.opened || !events.length;
            if (!events.length) return;
            const focusKey = this.panel.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
            const event = events.find(event => event.runId === this.panelRun) || events[0]; this.panelRun = event.runId;
            const signature = JSON.stringify([event, events.map(value => [value.runId, value.name]), this.minimized, this.website]);
            const select = this.panel.querySelector('[data-focus="event-select"]');
            // Keep the native dropdown intact during countdown ticks and while choosing.
            // Fresh scores can render on blur; a confirmed event change renders immediately.
            if (signature === this.panelSignature || (select && document.activeElement === select && this.renderedPanelRun === event.runId && !this.minimized)) {
                this.updatePanelTimer(event);
                return;
            }
            this.panelSignature = signature; this.renderedPanelRun = event.runId;
            this.panel.replaceChildren();
            if (this.minimized) {const open = button(event.name+' · Open', () => {this.minimized = false; this.renderPanel();}); open.dataset.focus = 'minimize'; this.panel.append(open); return;}
            const header = node('header', 'ev-header');
            const title = node('div', 'ev-heading');
            const headline = node('div', 'ev-live-headline');
            headline.append(node('strong', '', event.name), node('p', 'ev-timer'));
            title.append(emblem(eventArt[event.rules[0]?.type] || 'board'), headline);
            header.append(title);
            const minimize = button('−', () => {this.minimized = true; this.renderPanel(); this.panel.querySelector('button')?.focus();}); minimize.dataset.focus = 'minimize'; minimize.setAttribute('aria-label', 'Minimize event panel'); header.append(minimize); this.panel.append(header);
            const content = node('div', 'ev-panel-content');
            if (events.length > 1) {const select = node('select'); select.setAttribute('aria-label', 'Choose active event'); select.dataset.focus = 'event-select'; for (const value of events) {const option = node('option', '', value.name); option.value = value.runId; option.selected = value === event; select.append(option);} select.addEventListener('change', () => {this.panelRun = select.value; this.renderPanel();}); content.append(select);}
            const team = event.teams.find(team => team.id === event.teamId);
            const score = node('section', 'ev-score');
            if (event.registrationRequired && !event.signedUp) {
                score.append(node('span', '', 'You’re not signed up.'));
            } else {
                const total = node('div', 'ev-score-total');
                total.append(node('small', '', 'Your score'), node('strong', '', event.myScore?.score ?? 0), node('span', '', 'points'));
                score.append(total);
                if (event.myScore) {
                    const rank = node('div', 'ev-score-rank');
                    rank.append(node('small', '', 'Rank'), node('strong', '', '#'+event.myScore.rank));
                    score.append(rank);
                }
                if (team || (event.teams.length && event.signedUp)) score.append(node('small', 'ev-score-team', team ? team.name : 'Team pending'));
            }
            content.append(score);
            if (event.rules.length) content.append(node('h3', 'ev-panel-label', 'How to score'), scoringRules(event.rules, true));
            const standings = node('section', 'ev-compact-standings');
            standings.append(node('h3', 'ev-panel-label', 'Standings'));
            this.standings(standings, event);
            content.append(standings);
            if (event.prizes.length) content.append(node('p', 'ev-muted', 'Prizes: '+event.prizes.map(prize => prize.label).join(' · ')));
            const link = this.detailsLink(event, 'Full standings & rules'); if (link) {link.dataset.focus = 'details'; content.append(link);} this.panel.append(content);
            this.updatePanelTimer(event);
            if (focusKey) Array.from(this.panel.querySelectorAll('[data-focus]')).find(control => control.dataset.focus === focusKey)?.focus();
        }

        updatePanelTimer(event) {
            const timer = this.panel.querySelector('.ev-timer');
            if (!timer) return;
            const remaining = Math.max(0, Math.ceil((Date.parse(event.endsAt)-this.now())/1000));
            timer.textContent = 'LIVE · '+(remaining >= 3600 ? Math.floor(remaining/3600)+'h ' : '')+Math.floor(remaining%3600/60)+'m '+remaining%60+'s left';
        }

        disconnect() {this.dailyReward?.destroy(); this.disabled = true; clearInterval(this.timer); this.live = []; this.panel.hidden = true; this.close();}
    }
    EventBoard.visibleEvents = visibleEvents; EventBoard.safeDetailsUrl = safeDetailsUrl; EventBoard.ruleLabel = ruleLabel;
    return EventBoard;
});
