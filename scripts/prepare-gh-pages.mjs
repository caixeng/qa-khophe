import { copyFileSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const distDir = 'dist';
const indexHtml = join(distDir, 'index.html');

if (existsSync(indexHtml)) {
  // 0. Đồng bộ mã phiên bản vào sw.js để thiết bị tự động làm mới cache mỗi lần deploy
  const versionPath = join(distDir, 'version.json');
  const swPath = join(distDir, 'sw.js');
  if (existsSync(versionPath) && existsSync(swPath)) {
    try {
      const verData = JSON.parse(readFileSync(versionPath, 'utf8'));
      const swContent = readFileSync(swPath, 'utf8').replace(
        /const CACHE_NAME = '[^']+';/,
        `const CACHE_NAME = 'khophe-shell-${verData.version || Date.now()}';`,
      );
      writeFileSync(swPath, swContent);
    } catch (e) {
      console.warn('Could not stamp sw.js version:', e);
    }
  }

  // 1. 404.html fallback cho mọi route động (VD: /doi-tac/:id)
  copyFileSync(indexHtml, join(distDir, '404.html'));

  // 2. .nojekyll để GitHub Pages phục vụ nguyên vẹn mọi file tĩnh
  writeFileSync(join(distDir, '.nojekyll'), '');

  // 3. Tạo sẵn index.html cho các route chính để trình duyệt nhận HTTP 200 OK khi F5
  const routes = [
    'login',
    'phe',
    'tai-chinh',
    'ton-kho',
    'nhan-vien',
    'bao-cao',
    'danh-ba',
    'doi-soat',
    'cai-dat',
    'nhap-phe',
    'xay-phe',
    'xuat-phe',
    'can-phe',
    'cong-no',
    'chi-phi',
  ];

  for (const r of routes) {
    const dir = join(distDir, r);
    mkdirSync(dir, { recursive: true });
    copyFileSync(indexHtml, join(dir, 'index.html'));
  }

  console.log('Prepared GitHub Pages SPA routes in dist/');
}
