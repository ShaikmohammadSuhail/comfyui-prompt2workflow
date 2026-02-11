const express = require('express');
const fs = require('fs');
const path = require('path');

// Load environment variables
require('dotenv').config({ path: '.env.local' });

const app = express();
const PORT = 3001;

app.use(express.json());

// CORS
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  next();
});

// Request logger for API routes
app.use('/api', (req, res, next) => {
  console.log(`\n[API] ${req.method} ${req.path}`);
  next();
});

// Wire up all API routes
app.all('/api/generate-workflow', require('./api/generate-workflow'));
app.all('/api/enhance-prompt', require('./api/enhance-prompt'));
app.all('/api/admin/check', require('./api/admin/check'));
app.all('/api/admin/upload-template', require('./api/admin/upload-template'));
app.all('/api/community/pending', require('./api/community/pending'));
app.all('/api/community/submit', require('./api/community/submit'));
app.all('/api/community/review', require('./api/community/review'));

// Serve static files from Frontend/dist
app.use(express.static(path.join(__dirname, 'Frontend/dist')));

// SPA fallback - must be last
app.use((req, res) => {
  const indexPath = path.join(__dirname, 'Frontend/dist/index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(503).send(`
      <h1>Frontend not built</h1>
      <p>Run: cd Frontend && npm run build</p>
      <p>Or for dev: cd Frontend && npm run dev (in another terminal)</p>
    `);
  }
});

app.listen(PORT, () => {
  console.log(`\n🚀 Server running at http://localhost:${PORT}`);
  console.log(`   Frontend: http://localhost:${PORT}/`);
  console.log(`   API Test: http://localhost:${PORT}/api/admin/check`);
  console.log(`\n   ADMIN_USER_ID: ${process.env.ADMIN_USER_ID || '❌ NOT SET'}\n`);
});
