(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./pinball-tables'));
    else define(['pinball-tables'], factory);
})(function ({BOARD_WIDTH, BOARD_HEIGHT, PLUNGER}) {
    const BALL_RADIUS = 5;
    const TIME_STEP = 1 / 240;
    const GRAVITY = 520;
    const SPEED_LIMIT = 1530;
    const RAIL_RADIUS = 2;
    const FLIPPER_LENGTH = 44;
    const FLIPPER_REST = 0.37;
    const FLIPPER_RAISED = -0.57;
    const FLIPPER_RADIUS = 6;

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const countDown = (value, seconds) => Math.max(0, value - seconds);

    function flipperAt(side, x, direction) {
        return {
            side, x, y: 466, x2: x + direction * Math.cos(FLIPPER_REST) * FLIPPER_LENGTH,
            y2: 466 + Math.sin(FLIPPER_REST) * FLIPPER_LENGTH, direction, radius: FLIPPER_RADIUS,
            angle: FLIPPER_REST, speed: 0, held: false
        };
    }

    function nearestPoint(x, y, x1, y1, x2, y2) {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const along = clamp(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy), 0, 1);
        return {x: x1 + along * dx, y: y1 + along * dy, along};
    }

    class PinballEngine {
        constructor(table, onEvent = () => {}) {
            this.table = table;
            this.onEvent = onEvent;
            this.progressGoal = table.progressGoal;
            this.restart();
        }

        restart() {
            this.accumulator = 0;
            this.score = 0;
            this.balls = 3;
            this.modeTime = 0;
            this.laneHits = new Set();
            this.targetHits = new Set();
            this.comboTime = 0;
            this.flippers = [flipperAt('left', 99, 1), flipperAt('right', 211, -1)];
            this.ball = {};
            this.resetBall();
            this.emit('restart', {balls: this.balls, score: this.score});
        }

        get progress() {
            if (this.modeTime > 0) return this.progressGoal;
            return this.targetHits.size + this.laneHits.size;
        }

        get multiplier() {
            return this.modeTime > 0 ? this.table.mode.multiplier : 1;
        }

        resetBall() {
            this.phase = 'ready';
            this.tilt = 0;
            this.tilted = false;
            this.nudgeCooldown = 0;
            this.ballSave = 0;
            this.saveAvailable = true;
            this.stallTime = 0;
            this.laneInside = new Set();
            this.targetCooldowns = this.table.targets.map(() => 0);
            this.slingCooldowns = this.table.walls.map(() => 0);
            this.cancelLaunch();
            this.seatBall();
        }

        seatBall() {
            this.ball.x = PLUNGER.x;
            this.ball.y = PLUNGER.y;
            this.ball.vx = 0;
            this.ball.vy = 0;
        }

        emit(type, payload = {}) {
            this.onEvent({type, x: this.ball.x, y: this.ball.y, points: 0, ...payload});
        }

        award(type, points, payload) {
            const multiplier = this.multiplier;
            const total = points * multiplier;
            this.score += total;
            this.emit(type, {...payload, points: total, multiplier});
        }

        setFlipper(side, held) {
            const flipper = this.flippers.find(candidate => candidate.side === side);
            if (!flipper || flipper.held === held) return;
            flipper.held = held;
            if (held && !this.tilted && this.phase !== 'over') {
                this.emit('flipper', {side, x: flipper.x, y: flipper.y});
            }
        }

        setLaunch(held) {
            if (this.phase !== 'ready' || this.launchHeld === held) return;
            if (held) this.launchHeld = true;
            else this.launch(this.charge);
        }

        cancelLaunch() {
            this.launchHeld = false;
            this.charge = 0;
        }

        launch(charge, saved = false) {
            this.cancelLaunch();
            this.seatBall();
            this.phase = 'playing';
            this.ballSave = this.saveAvailable ? 5 : 0;
            this.ball.vy = -790 - 380 * charge;
            this.emit('launch', {charge, saved});
        }

        nudge(direction) {
            if (this.phase !== 'playing' || this.tilted || this.nudgeCooldown > 0) return;
            this.nudgeCooldown = 0.2;
            this.tilt = Math.min(1, this.tilt + 0.44);
            if (this.tilt === 1) {
                this.tilted = true;
                this.saveAvailable = false;
                this.ballSave = 0;
                this.emit('tilt', {tilt: this.tilt});
                return;
            }
            direction = Math.sign(direction);
            this.ball.vx += 175 * direction;
            this.ball.vy -= direction ? 165 : 230;
            this.emit('nudge', {direction, tilt: this.tilt});
        }

        step(seconds) {
            if (!Number.isFinite(seconds) || seconds <= 0) return;
            this.accumulator += Math.min(seconds, 0.125);
            while (this.accumulator >= TIME_STEP) {
                this.accumulator -= TIME_STEP;
                this.tick();
            }
        }

        tick() {
            for (const flipper of this.flippers) this.moveFlipper(flipper);
            if (this.phase === 'ready') {
                if (this.launchHeld) this.charge = Math.min(1, this.charge + TIME_STEP / 0.78);
                return;
            }
            if (this.phase !== 'playing') return;

            this.tickTimers();
            const ball = this.ball;
            const previousY = ball.y;
            ball.vy += GRAVITY * TIME_STEP;
            this.limitSpeed();
            ball.x += ball.vx * TIME_STEP;
            ball.y += ball.vy * TIME_STEP;

            this.table.walls.forEach((wall, index) => this.contactRail(wall, index, previousY));
            this.table.bumpers.forEach((bumper, index) => this.contactBumper(bumper, index));
            this.table.targets.forEach((target, index) => this.contactTarget(target, index));
            for (const flipper of this.flippers) this.contactFlipper(flipper);
            this.table.lanes.forEach((lane, index) => this.contactLane(lane, index));

            if (ball.y > BOARD_HEIGHT + BALL_RADIUS || ball.x < -BALL_RADIUS || ball.x > BOARD_WIDTH + BALL_RADIUS) {
                this.drain();
            } else if (ball.x > 283 && ball.y > 485 && ball.vy > 0) {
                // A returning ball in the shooter lane gets another trip up the ramp.
                ball.vx = 0;
                ball.vy = -945;
            } else {
                this.recoverStall();
            }
        }

        tickTimers() {
            this.ballSave = countDown(this.ballSave, TIME_STEP);
            this.nudgeCooldown = countDown(this.nudgeCooldown, TIME_STEP);
            if (!this.tilted) this.tilt = countDown(this.tilt, 0.31 * TIME_STEP);
            if (this.modeTime > 0) {
                this.modeTime = countDown(this.modeTime, TIME_STEP);
                if (this.modeTime === 0) this.clearProgress();
            }
            if (this.comboTime > 0) {
                this.comboTime = countDown(this.comboTime, TIME_STEP);
                if (this.comboTime === 0) this.clearProgress();
            }
        }

        moveFlipper(flipper) {
            const raised = flipper.held && !this.tilted && this.phase !== 'over';
            const goal = raised ? FLIPPER_RAISED : FLIPPER_REST;
            const previous = flipper.angle;
            const pace = (raised ? 21 : 12) * TIME_STEP;
            flipper.angle += clamp(goal - previous, -pace, pace);
            flipper.speed = (flipper.angle - previous) / TIME_STEP;
            flipper.x2 = flipper.x + flipper.direction * Math.cos(flipper.angle) * FLIPPER_LENGTH;
            flipper.y2 = flipper.y + Math.sin(flipper.angle) * FLIPPER_LENGTH;
        }

        separate(x, y, radius) {
            const ball = this.ball;
            const dx = ball.x - x;
            const dy = ball.y - y;
            const distance = Math.hypot(dx, dy);
            const reach = BALL_RADIUS + radius;
            if (distance >= reach) return null;
            const nx = distance > 0 ? dx / distance : 0;
            const ny = distance > 0 ? dy / distance : -1;
            ball.x = x + nx * reach;
            ball.y = y + ny * reach;
            return {nx, ny};
        }

        bounce(normal, elasticity, power = 0, surfaceX = 0, surfaceY = 0) {
            if (!normal) return 0;
            const {nx, ny} = normal;
            const ball = this.ball;
            const impact = (surfaceX - ball.vx) * nx + (surfaceY - ball.vy) * ny;
            if (impact <= 0) return 0;
            const impulse = impact * (1 + elasticity) + power;
            ball.vx += nx * impulse;
            ball.vy += ny * impulse;
            return impact;
        }

        contactRail(wall, index, previousY) {
            const ball = this.ball;
            const nearest = nearestPoint(ball.x, ball.y, wall.x1, wall.y1, wall.x2, wall.y2);
            if (wall.kind === 'gate') {
                if (ball.x < wall.x1 || ball.vy <= 0 || previousY > nearest.y) return;
                const normal = this.separate(nearest.x, nearest.y, RAIL_RADIUS);
                const speed = this.bounce(normal, 0.68);
                if (speed > 0) ball.vx -= 160;
                if (speed > 210) this.emit('rail', {index, speed, x: nearest.x, y: nearest.y});
                return;
            }
            if (this.slingCooldowns[index] > 0) {
                this.slingCooldowns[index] = countDown(this.slingCooldowns[index], TIME_STEP);
            }
            const normal = this.separate(nearest.x, nearest.y, RAIL_RADIUS);
            const active = wall.kind === 'sling' && !this.tilted && this.slingCooldowns[index] === 0;
            const speed = this.bounce(normal, active ? 0.9 : 0.72, active ? 330 : 0);
            if (active && speed > 0) {
                this.slingCooldowns[index] = 0.24;
                this.award('sling', 110, {index, speed, x: nearest.x, y: nearest.y});
            } else if (speed > 210) this.emit('rail', {index, speed, x: nearest.x, y: nearest.y});
        }

        contactBumper(bumper, index) {
            const normal = this.separate(bumper.x, bumper.y, bumper.radius);
            const speed = this.bounce(normal, 0.84, this.tilted ? 0 : bumper.power);
            if (speed > 0 && !this.tilted) {
                this.award('bumper', bumper.points, {index, speed, x: bumper.x, y: bumper.y});
            }
        }

        contactTarget(target, index) {
            const mode = this.table.mode;
            if (mode.type === 'drop-targets' && this.targetHits.has(index)) return;
            this.targetCooldowns[index] = countDown(this.targetCooldowns[index], TIME_STEP);
            const normal = this.separate(target.x, target.y, target.radius);
            const speed = this.bounce(normal, 0.81, this.tilted ? 0 : 155);
            if (speed <= 0 || this.tilted || this.targetCooldowns[index] > 0) return;
            this.targetCooldowns[index] = 0.32;
            const ready = this.modeTime === 0 && this.laneHits.size === this.table.lanes.length;
            if (mode.type === 'drop-targets' || (mode.type === 'treasure' && index === 0 && ready)) {
                this.targetHits.add(index);
            }
            this.award('target', target.points, {index, speed, x: target.x, y: target.y});
            if (this.progress === this.progressGoal && this.modeTime === 0) this.startMode(target);
        }

        contactFlipper(flipper) {
            const ball = this.ball;
            const nearest = nearestPoint(ball.x, ball.y, flipper.x, flipper.y, flipper.x2, flipper.y2);
            const normal = this.separate(nearest.x, nearest.y, FLIPPER_RADIUS);
            if (!normal) return;
            const lever = nearest.along * FLIPPER_LENGTH;
            const surfaceX = -flipper.direction * Math.sin(flipper.angle) * flipper.speed * lever;
            const surfaceY = Math.cos(flipper.angle) * flipper.speed * lever;
            const powered = flipper.speed < 0 && normal.ny < -0.2 && !this.tilted;
            const speed = this.bounce(normal, powered ? 0.92 : 0.54, powered ? 160 : 0, surfaceX, surfaceY);
            if (powered && speed > 0) {
                this.emit('flip-hit', {side: flipper.side, speed, x: nearest.x, y: nearest.y});
            }
        }

        contactLane(lane, index) {
            const inside = Math.hypot(this.ball.x - lane.x, this.ball.y - lane.y) < lane.radius;
            if (!inside) {
                this.laneInside.delete(index);
                return;
            }
            if (this.laneInside.has(index) || this.tilted) return;
            this.laneInside.add(index);
            const mode = this.table.mode;
            if (this.modeTime === 0 && mode.type !== 'drop-targets') {
                this.laneHits.add(index);
                if (mode.type === 'orbit' && this.comboTime === 0) this.comboTime = mode.combo;
            }
            this.award('lane', lane.points, {index, label: lane.label, chain: this.laneHits.size, x: lane.x, y: lane.y});
            if (this.progress === this.progressGoal && this.modeTime === 0) this.startMode(lane);
        }

        startMode({x, y}) {
            const {duration, multiplier, bonus} = this.table.mode;
            this.comboTime = 0;
            this.modeTime = duration;
            this.score += bonus;
            this.emit('mode', {x, y, label: this.table.modeName, points: bonus, multiplier});
        }

        clearProgress() {
            this.comboTime = 0;
            this.laneHits.clear();
            this.targetHits.clear();
        }

        limitSpeed() {
            const ball = this.ball;
            const speed = Math.hypot(ball.vx, ball.vy);
            if (speed > SPEED_LIMIT) {
                ball.vx *= SPEED_LIMIT / speed;
                ball.vy *= SPEED_LIMIT / speed;
            }
        }

        recoverStall() {
            const ball = this.ball;
            const speed = Math.hypot(ball.vx, ball.vy);
            this.stallTime = speed < 65 ? this.stallTime + TIME_STEP : countDown(this.stallTime, TIME_STEP * 3);
            if (this.stallTime < 1.45) return;
            this.stallTime = 0;
            if (this.tilted) this.drain();
            else {
                ball.vx = ball.x < 145 ? 168 : -168;
                ball.vy = -365;
                this.emit('recover');
            }
        }

        drain() {
            if (this.ballSave > 0 && this.saveAvailable) {
                this.saveAvailable = false;
                this.emit('save', {balls: this.balls, score: this.score});
                this.launch(0.55, true);
                return;
            }
            this.balls -= 1;
            this.emit('drain', {balls: this.balls, score: this.score});
            if (this.modeTime > 0 || this.table.mode.type === 'orbit') this.clearProgress();
            this.modeTime = 0;
            if (this.balls > 0) this.resetBall();
            else {
                this.phase = 'over';
                this.emit('over', {balls: 0, score: this.score});
            }
        }
    }

    return {BALL_RADIUS, PinballEngine};
});
