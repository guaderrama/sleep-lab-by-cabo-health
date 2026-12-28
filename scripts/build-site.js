'use strict';
// Copies to dist/ only what visitors need. Tests, documents and the Worker's code stay out.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PUBLIC = ['index.html', 'offline.html', 'manifest.json', 'sw.js', '_headers', 'css', 'icons', 'js', 'vendor'];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST);
for (const name of PUBLIC) fs.cpSync(path.join(ROOT, name), path.join(DIST, name), { recursive: true });
console.log('dist/ ready: ' + PUBLIC.join(', '));
