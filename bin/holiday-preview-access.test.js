const {request} = require('node:http');
const express = require('express');
const {createAccess, previewOrigin} = require('./holiday-preview-access');

const origin = 'https://holiday-preview.example';
const password = 'fixture-password-for-the-holiday-test-only';
let server, access;

beforeAll(async () => {
    access = createAccess(origin, password);
    const app = express();
    access.install(app);
    app.get('/holiday/', (_req, res) => res.send('Christmas and New Year'));
    app.get('/img/tile.png', (_req, res) => res.send('test sprite'));
    await new Promise(resolve => {server = app.listen(0, '127.0.0.1', resolve);});
});

afterAll(() => new Promise(resolve => server.close(resolve)));

function send(path, {form, requestOrigin, cookie} = {}) {
    const headers = {Accept: 'text/html'};
    if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (requestOrigin) headers.Origin = requestOrigin;
    if (cookie) headers.Cookie = cookie;
    return new Promise((resolve, reject) => {
        const req = request({hostname: '127.0.0.1', port: server.address().port, path,
            method: form ? 'POST' : 'GET', headers}, res => {
            let body = '';
            res.setEncoding('utf8').on('data', chunk => {body += chunk;});
            res.on('end', () => resolve({status: res.statusCode, headers: res.headers, body}));
        });
        req.on('error', reject).end(form);
    });
}

test('the gate protects the menu, static assets and socket admission with the same cookie', async () => {
    const [menu, asset] = await Promise.all([send('/holiday/'), send('/img/tile.png')]);
    expect(menu).toMatchObject({status: 401, body: expect.stringContaining('Playtest password')});
    expect(menu.headers['cache-control']).toBe('private, no-store');
    expect(asset.status).toBe(401);
    expect(access.allowed({headers: {}})).toBe(false);

    const form = new URLSearchParams({password}).toString();
    expect((await send('/holiday/access', {form, requestOrigin: 'https://elsewhere.example'})).status).toBe(403);
    expect((await send('/holiday/access', {form: 'password=wrong', requestOrigin: origin})).status).toBe(401);
    const login = await send('/holiday/access', {form, requestOrigin: origin});
    expect(login).toMatchObject({status: 303, headers: {location: '/holiday/'}});
    const [issued] = login.headers['set-cookie'];
    expect(issued).toMatch(/^__Host-holiday_preview_[a-f0-9]{12}=/);
    expect(issued).toMatch(/HttpOnly; Secure; SameSite=Strict/);
    const cookie = issued.split(';')[0];
    expect(await send('/img/tile.png', {cookie})).toMatchObject({status: 200, body: 'test sprite'});
    expect(access.allowed({headers: {cookie, origin}})).toBe(true);
    expect(access.allowed({headers: {cookie, origin: 'https://elsewhere.example'}})).toBe(false);
    expect(access.allowed({headers: {cookie: cookie + 'a'}})).toBe(false);
    expect(createAccess(origin, password).allowed({headers: {cookie}})).toBe(false);
});

test('private access fails closed and public preview URLs require HTTPS', () => {
    expect(() => createAccess(origin, '')).toThrow('HOLIDAY_PREVIEW_PASSWORD');
    expect(() => previewOrigin('http://preview.example', 8076)).toThrow('HTTPS origin');
    expect(previewOrigin(origin, 8076)).toBe(origin);
    expect(previewOrigin(undefined, 8076)).toBe('http://127.0.0.1:8076');
});
