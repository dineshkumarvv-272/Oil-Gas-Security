const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

let errorCount = 0;
let fileCount = 0;

function checkDir(dir) {
  const fullDir = path.resolve(__dirname, '..', dir);
  if (!fs.existsSync(fullDir)) return;
  const files = fs.readdirSync(fullDir, { withFileTypes: true });
  for (const f of files) {
    const fullPath = path.join(fullDir, f.name);
    if (f.isDirectory()) {
      if (f.name !== 'node_modules' && f.name !== '.git') checkDir(path.relative(path.resolve(__dirname, '..'), fullPath));
    } else if (f.name.endsWith('.js')) {
      fileCount++;
      try {
        execSync(`node --check "${fullPath}"`);
      } catch (err) {
        console.error(`Syntax error in ${fullPath}:`, err.message);
        errorCount++;
      }
    }
  }
}

['public/js', 'services', 'routes', 'middleware', 'scripts', 'models', 'utils'].forEach(d => checkDir(d));

fileCount++;
try {
  execSync(`node --check "${path.resolve(__dirname, '..', 'server.js')}"`);
} catch (err) {
  console.error('Syntax error in server.js:', err.message);
  errorCount++;
}

console.log(`Checked ${fileCount} JavaScript files.`);
console.log(`Total syntax errors: ${errorCount}`);
process.exit(errorCount > 0 ? 1 : 0);
