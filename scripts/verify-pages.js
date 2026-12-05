const fs = require('fs');
const path = require('path');

const publicDir = path.join(__dirname, '..', 'public');
const files = fs.readdirSync(publicDir).filter(f => f.endsWith('.html'));

console.log('--- HTML PAGES AUDIT ---');
let allOk = true;

files.forEach(f => {
  const content = fs.readFileSync(path.join(publicDir, f), 'utf8');
  const isLogin = f === 'login.html';
  const hasNavbarHeader = content.includes('appNavbar');
  const hasSharedCss = content.includes('shared.css');
  const hasNavbarJs = content.includes('navbar.js');
  const hasPagesConfig = content.includes('pagesConfig.js');
  const hasPageGuard = content.includes('pageGuard.js');

  const status = {
    css: isLogin ? true : hasSharedCss,
    header: isLogin ? true : hasNavbarHeader,
    navJs: isLogin ? true : hasNavbarJs,
    config: isLogin ? true : hasPagesConfig,
    guard: isLogin || f === 'dashboard.html' ? true : hasPageGuard
  };

  const ok = Object.values(status).every(Boolean);
  if (!ok) allOk = false;

  console.log(
    f.padEnd(28) +
    ' | CSS: ' + (status.css ? 'OK' : 'MISSING') +
    ' | Header: ' + (status.header ? 'OK' : 'MISSING') +
    ' | NavJS: ' + (status.navJs ? 'OK' : 'MISSING') +
    ' | Config: ' + (status.config ? 'OK' : 'MISSING') +
    ' | Guard: ' + (status.guard ? 'OK' : 'MISSING')
  );
});

console.log('------------------------');
console.log('Result: ' + (allOk ? 'ALL PAGES UNIFORM & HEALTHY' : 'SOME PAGES NEED FIXES'));
