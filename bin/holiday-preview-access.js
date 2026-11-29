const crypto = require('node:crypto');
const express = require('express');
const {createTicketAdmission} = require('../server/js/holidaypreview');

const duration = 8 * 60 * 60 * 1000;
const digest = value => crypto.createHash('sha256').update(value).digest();

const page = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Private LooperLands playtest</title>
<style>
:root{color-scheme:dark;font:17px/1.5 system-ui;background:#142332;color:#f2edda}
main{max-width:28rem;margin:12vh auto;padding:1.5rem}
input,button{box-sizing:border-box;width:100%;font:inherit;margin:.5rem 0;padding:.6rem;border:1px solid #738988;border-radius:.3rem}
button{background:#244052;color:inherit;cursor:pointer}
</style><main><h1>Private LooperLands playtest</h1>
<form method="post" action="/holiday/access"><label>Playtest password
<input type="password" name="password" autocomplete="current-password" required></label>
<button>Open preview</button></form></main></html>`;

function createAccess(origin, password) {
    if (typeof password !== 'string' || password.length < 32) {
        throw new Error('Set HOLIDAY_PREVIEW_PASSWORD to a random value of at least 32 characters.');
    }
    const expected = digest(password);
    const key = crypto.randomBytes(32);
    const sign = expires => crypto.createHmac('sha256', key).update(expires).digest();
    const secure = origin.startsWith('https://');
    // Loopback previews on different ports also need separate browser cookies.
    const cookie = (secure ? '__Host-' : '') + 'holiday_preview_' + digest(origin).toString('hex').slice(0, 12);
    const prefix = cookie + '=';
    const acceptTicket = createTicketAdmission(password, origin);

    function allowed(req) {
        if (req.headers.origin && req.headers.origin !== origin) return false;
        const value = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix));
        const match = value?.slice(prefix.length).match(/^(\d+)\.([a-f0-9]{64})$/);
        return !!match && Number(match[1]) > Date.now() && crypto.timingSafeEqual(sign(match[1]), Buffer.from(match[2], 'hex'));
    }

    function grant(res) {
        const expires = String(Date.now() + duration);
        res.cookie(cookie, expires + '.' + sign(expires).toString('hex'), {
            maxAge: duration, httpOnly: true, secure, sameSite: 'strict', path: '/'
        });
    }

    function install(app) {
        app.use((req, res, next) => {
            res.set('Cache-Control', 'private, no-store');
            next();
        });
        app.post('/holiday/access', express.urlencoded({extended: false, limit: '1kb'}), (req, res) => {
            if (req.headers.origin !== origin) return res.sendStatus(403);
            const candidate = req.body?.password;
            if (typeof candidate !== 'string' || !crypto.timingSafeEqual(expected, digest(candidate))) {
                return res.status(401).type('html').send(page);
            }
            grant(res);
            res.redirect(303, '/holiday/');
        });
        app.post('/holiday/join', express.urlencoded({extended: false, limit: '2kb'}), (req, res) => {
            if (!acceptTicket(req.body?.ticket, req.headers.origin)) return res.sendStatus(403);
            grant(res);
            // Let a navigation from another site finish before the strict cookie is needed.
            res.type('html').send('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/holiday/"><title>Opening LooperLands preview</title><a href="/holiday/">Open the holiday preview</a>');
        });
        app.use((req, res, next) => {
            if (allowed(req)) return next();
            if (req.method === 'GET' && req.accepts('html')) return res.status(401).type('html').send(page);
            res.sendStatus(401);
        });
    }
    return {allowed, install};
}

function previewOrigin(value, port) {
    const local = 'http://127.0.0.1:' + port;
    if (!value) return local;
    const url = new URL(value);
    if (url.origin !== value || (url.protocol !== 'https:' && value !== local)) {
        throw new Error('HOLIDAY_PREVIEW_URL must be an HTTPS origin, or the local loopback URL for testing.');
    }
    return url.origin;
}

module.exports = {createAccess, previewOrigin};
