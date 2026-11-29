const {createHmac, randomUUID, timingSafeEqual} = require('node:crypto');

const ticketLifetime = 60_000;
const sign = (password, payload) => createHmac('sha256', password).update(payload).digest();

function originFor(value) {
    if (!value) return null;
    try {
        const url = new URL(value);
        if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
        if (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1')) return url.origin;
    } catch (_) { return null; }
    return null;
}

function issueTicket(password, issuer, audience) {
    const payload = Buffer.from(JSON.stringify({issuer, audience, expires: Date.now() + ticketLifetime, id: randomUUID()})).toString('base64url');
    return payload + '.' + sign(password, payload).toString('base64url');
}

function createTicketAdmission(password, audience) {
    const used = new Map();
    return (ticket, issuer) => {
        if (!issuer || typeof ticket !== 'string') return false;
        const match = ticket.match(/^([\w-]{1,1200})\.([\w-]{43})$/);
        if (!match || !timingSafeEqual(sign(password, match[1]), Buffer.from(match[2], 'base64url'))) return false;

        let claims;
        try { claims = JSON.parse(Buffer.from(match[1], 'base64url').toString()); }
        catch (_) { return false; }
        const {issuer: origin, audience: destination, expires, id} = claims || {};
        const now = Date.now();
        if (origin !== issuer || destination !== audience || !Number.isInteger(expires) ||
            expires <= now || typeof id !== 'string') return false;
        for (const [redeemed, until] of used) if (until <= now) used.delete(redeemed);
        if (used.has(id)) return false;
        used.set(id, expires);
        return true;
    };
}

function isHolidayCommand(text) {
    return typeof text === 'string' && /^\s*\/holiday(?:\s|$)/i.test(text);
}

function installHolidayPreview(app, {appUrl, hasActiveSession, env = process.env}) {
    const issuer = originFor(appUrl);
    const password = env.HOLIDAY_PREVIEW_PASSWORD;
    const audiences = new Map([
        ['christmas', originFor(env.HOLIDAY_PREVIEW_CHRISTMAS_URL)],
        ['new-year', originFor(env.HOLIDAY_PREVIEW_NEW_YEAR_URL)]
    ]);
    if (!issuer || !password || password.length < 32 || ![...audiences.values()].some(Boolean)) return;
    app.post('/session/:sessionId/holiday-preview', (req, res) => {
        res.set('Cache-Control', 'no-store');
        if (req.headers.origin !== issuer || !hasActiveSession(req.params.sessionId)) return res.sendStatus(403);

        const audience = audiences.get(req.body?.pack);
        if (!audience || audience === issuer) return res.sendStatus(404);
        res.json({url: audience + '/holiday/join', ticket: issueTicket(password, issuer, audience)});
    });
}

module.exports = {installHolidayPreview, createTicketAdmission, isHolidayCommand};
