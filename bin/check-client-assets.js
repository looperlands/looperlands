const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, '../client-build'));
const missing = new Set();

function checkAsset(asset, baseDir = buildDir) {
    if (/^(?:[a-z]+:)?\/\//i.test(asset) || /^[a-z]+:/i.test(asset)) {
        return;
    }
    asset = asset.split(/[?#]/)[0];
    const file = asset.startsWith('/')
        ? path.join(buildDir, asset.slice(1))
        : path.resolve(baseDir, asset);
    if (!fs.existsSync(file)) {
        missing.add(path.relative(buildDir, file));
    }
}

function checkRuntimeDependencies(directory, documentDir = buildDir) {
    for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            checkRuntimeDependencies(file, documentDir);
        } else if (/\.m?js$/.test(entry.name)) {
            const source = fs.readFileSync(file, 'utf8');
            if (entry.name.endsWith('.mjs') && documentDir !== buildDir) {
                for (const statement of acorn.parse(source, {ecmaVersion: 'latest', sourceType: 'module'}).body) {
                    if (statement.source) checkAsset(statement.source.value, path.dirname(file));
                }
            } else if (entry.name.endsWith('.mjs')) {
                for (const dependency of source.matchAll(/\bfrom\s*(["'])([^"']+)\1/g)) checkAsset(dependency[2], path.dirname(file));
            }
            // Worker URLs resolve from the document; importScripts resolves from the worker.
            for (const worker of source.matchAll(/new\s+(?:Shared)?Worker\s*\(\s*(["'])([^"']+)\1\s*[,)]/g)) {
                checkAsset(worker[2], documentDir);
            }
            for (const dependency of source.matchAll(/\b(?:importScripts|loadImg)\s*\(\s*(["'])([^"']+)\1\s*\)/g)) {
                checkAsset(dependency[2], path.dirname(file));
            }
            // Literal import() URLs resolve from their script, not the document.
            // Computed imports (for example map/game names) remain runtime checks.
            for (const dependency of source.matchAll(/\bimport\s*\(\s*(["'])([^"']+)\1\s*\)/g)) {
                checkAsset(dependency[2], path.dirname(file));
            }
        }
    }
}

const proxyCatalog = 'img/common/height-proxies/catalog.json';
const proxyModule = 'text!../' + proxyCatalog;

function checkProxyImages(profiles) {
    for (const [tileset, entry] of Object.entries(profiles)) {
        if (!entry || typeof entry.height !== 'string' || !entry.height ||
            (entry.paint !== undefined && (typeof entry.paint !== 'string' || !entry.paint))) {
            throw new Error('Invalid shadow proxy profile in client build: ' + tileset);
        }
        for (const image of [entry.height, entry.paint].filter(Boolean)) checkAsset(path.dirname(proxyCatalog) + '/' + image);
    }
}

function checkBundledAssets() {
    const file = path.join(buildDir, 'js/game.js');
    if (!fs.existsSync(file)) return;
    const nodes = [acorn.parse(fs.readFileSync(file, 'utf8'), {ecmaVersion: 'latest'})];
    const names = new Set(), sprites = new Map();
    let profiles, needsProxyCatalog = false;
    while (nodes.length) {
        const node = nodes.pop();
        if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression' &&
            node.left.object.type === 'ThisExpression' && node.left.property.name === 'spriteNames') {
            if (node.right.type !== 'ArrayExpression' || node.right.elements.some(value =>
                value?.type !== 'Literal' || typeof value.value !== 'string')) {
                throw new Error('Client build startup sprite names must be a literal string array.');
            }
            for (const value of node.right.elements) names.add(value.value);
        }
        if (node.type === 'CallExpression' && node.callee.name === 'define') {
            const [id, dependencies] = node.arguments;
            if (dependencies?.elements?.some(item => item?.value === proxyModule)) needsProxyCatalog = true;
            if (id?.value === proxyModule) {
                const factory = node.arguments[node.arguments.length - 1];
                const content = factory.body?.body?.find(statement => statement.type === 'ReturnStatement')?.argument;
                if (typeof content?.value !== 'string') throw new Error('Invalid shadow proxy catalog in client build.');
                profiles = JSON.parse(content.value);
            }
        }
        // The optimizer embeds JSON as named text modules; these remain available
        // after the production build prunes the loose sprite metadata.
        if (node.type === 'CallExpression' && node.callee.name === 'define' &&
            /^text!\.\.\/sprites\/.+\.json$/.test(node.arguments[0]?.value || '')) {
            const factory = node.arguments[node.arguments.length - 1];
            const returned = factory.body?.body?.find(statement => statement.type === 'ReturnStatement')?.argument;
            if (returned?.type === 'Literal' && typeof returned.value === 'string') {
                const data = JSON.parse(returned.value);
                sprites.set(data.id, data);
            }
        }
        if (node.type === 'CallExpression' && node.callee.name === 'define' &&
            node.arguments[0]?.value === 'text!../../shared/js/mapmakerentities.json') {
            const factory = node.arguments[node.arguments.length - 1];
            const returned = factory.body?.body?.find(statement => statement.type === 'ReturnStatement')?.argument;
            if (returned?.type === 'Literal') for (const entry of JSON.parse(returned.value)) {
                names.add(entry.sprite.id); sprites.set(entry.sprite.id, entry.sprite);
            }
        }
        if (node.type === 'CallExpression' && node.callee.name === 'define' && node.arguments[0]?.value === 'mapmakerentities') {
            const factory = node.arguments[node.arguments.length - 1];
            const returned = factory.body?.body?.find(statement => statement.type === 'ReturnStatement')?.argument;
            for (const entry of returned?.elements || []) {
                const sprite = entry.properties?.find(property => property.key.name === 'sprite' || property.key.value === 'sprite')?.value;
                const id = sprite?.properties?.find(property => property.key.name === 'id' || property.key.value === 'id')?.value?.value;
                if (typeof id !== 'string') throw new Error('Invalid Toolbox sprite registration in client build.');
                names.add(id); sprites.set(id, {id});
            }
        }
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) {
                for (const child of value) if (child?.type) nodes.push(child);
            } else if (value?.type) nodes.push(value);
        }
    }
    if (profiles === undefined && needsProxyCatalog) {
        checkAsset(proxyCatalog);
        const catalogPath = path.join(buildDir, proxyCatalog);
        if (fs.existsSync(catalogPath)) profiles = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    }
    if (profiles !== undefined) checkProxyImages(profiles);
    for (const name of names) {
        const sprite = sprites.get(name);
        if (!sprite) throw new Error('Client build is missing startup sprite metadata: ' + name);
        // The renderer uses the bundled scale-1 images and upscales them itself.
        checkAsset('img/1/' + sprite.id + '.png');
    }
}

function checkEntryScripts(entry) {
    const html = fs.readFileSync(entry, 'utf8');
    for (const script of html.matchAll(/<script\b[^>]*>/gi)) {
        for (const attribute of script[0].matchAll(/\b(src|data-main)=["']([^"']+)["']/gi)) {
            let asset = attribute[2].split(/[?#]/)[0];
            if (attribute[1].toLowerCase() === 'data-main' && !asset.endsWith('.js')) asset += '.js';
            checkAsset(asset, path.dirname(entry));
        }
    }
}

checkEntryScripts(path.join(buildDir, 'index.html'));
const appsDir = path.join(buildDir, 'apps');
if (fs.existsSync(appsDir)) {
    for (const app of fs.readdirSync(appsDir, {withFileTypes: true})) {
        const entry = path.join(appsDir, app.name, 'index.html');
        if (app.isDirectory() && fs.existsSync(entry)) {
            checkEntryScripts(entry);
            checkRuntimeDependencies(path.dirname(entry), path.dirname(entry));
        }
    }
}
checkRuntimeDependencies(path.join(buildDir, 'js'));
checkBundledAssets();

if (missing.size) {
    throw new Error('Client build is missing runtime assets: ' + [...missing].join(', '));
}
console.log('All local entry, worker, dynamic-import and registered image assets are present in the client build.');
