// NGUỒN: file .ts này; main.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
import { mountRetakePage } from './page.js';
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => mountRetakePage(document), { once: true });
}
else {
    mountRetakePage(document);
}
