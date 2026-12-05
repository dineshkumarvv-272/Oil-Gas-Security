const fs = require('fs');
const path = require('path');

const publicDir = path.join(__dirname, '..', 'public');
const files = fs.readdirSync(publicDir).filter(f => f.endsWith('.html') && f !== 'login.html');

files.forEach(f => {
  const filePath = path.join(publicDir, f);
  let content = fs.readFileSync(filePath, 'utf8');
  if (!content.includes('js/theme.js')) {
    content = content.replace('<head>', '<head>\n<script src="js/theme.js"></script>');
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Added theme.js to <head> of ${f}`);
  }
});
console.log('Finished updating HTML heads.');
