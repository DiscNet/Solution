'use strict';

// Normalize relative paths when the hosting panel starts this file from elsewhere.
process.chdir(__dirname);

// Use the same supervisor for direct Node startup, updates and shutdown signals.
require('./DADOS/supervisor.js');
