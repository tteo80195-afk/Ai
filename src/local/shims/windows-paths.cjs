// Loaded before a project's own test scripts, on Windows only.
//
// Their little test server asks whether a path ends with „/“ to serve the main
// page. On Linux path.join keeps that „/“; on Windows it turns it into „\“, so
// the main page is never served and working programs look broken. Windows
// reads „/“ just as well, so only that last character is put back. Nothing in
// the project itself is changed.
"use strict";

const path = require("node:path");
const join = path.join;
path.join = (...parts) => join(...parts).replace(/\\$/, "/");
