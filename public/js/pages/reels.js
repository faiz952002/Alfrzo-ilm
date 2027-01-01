import { S, errMsg } from '../store.js';
import { t } from '../i18n.js';
import { h, icon, toast, clear } from '../ui.js';
import { skeletons, empty, errorBox, verifiedBadge, reportModal, needLogin } from '../components.js';

// 015: the reels bucket is private. A short-lived signed link is asked for each video; storage RLS only signs
// published reels of verified scholars (plus the owner's own and, for admins, every reel).
const signed = new Map();   // path -> { url, until }
export async function reelSrc(path) {
  const c = signed.get(path); if (c && c.until > Date.now()) return c.url;
  const r = await S.sb.storage.signedUrl('reels', path, 3600).catch(() => ({ url: null }));
  if (r.url) { signed.set(path, { url: r.url, until: Date.now() + 50 * 60 * 1000 }); return r.url; }
  // before migration 015 the bucket is public and has no read policy to sign with: the public address still works there
  return `${S.cfg.SUPABASE_URL}/storage/v1/object/public/reels/${path}`;
}
// A reel whose video file is missing (or cannot be played) gets a short notice instead of an empty black box.
// Nothing is deleted or changed: an admin can hide such a reel in Admin -> Reels.
export function watchMissing(v, onMissing) {
  v.addEventListener('error', () => {
    const box = v.parentElement; if (!box || box.classList.contains('reel-gone')) return;
    box.classList.add('reel-gone'); box.dataset.gone = t('reel.gone'); v.removeAttribute('src'); v.load?.();
    onMissing?.();
  });
  // a landscape or square video is shown whole (bars above and below) instead of having its sides cut off
  v.addEventListener('loadedmetadata', () => { v.classList.toggle('wide', v.videoWidth / (v.videoHeight || 1) > 0.75); });
  return v;
}
// sets the src once the link is known (the element is already on the page)
export const withReelSrc = (v, path, onMissing) => { watchMissing(v, onMissing); reelSrc(path).then(u => { if (!u) return; v.src = u; if (v.dataset.want === '1') v.play().catch(() => {}); }); return v; };

export default async function reels(view, ctx) {
  ctx.setTitle(t('reel.title'));
  const list = h('div.reels');
  // the head of the page: the owner's picture, with a real back button and the title in the reader's language
  view.append(h('div.page-title.rl-strip', h('img', { src: '/img/reels/strip.webp', srcset: '/img/reels/strip.webp 1280w, /img/reels/strip-l.webp 2000w', sizes: '(min-width:900px) 984px, 94vw', alt: '', width: 1280, height: 320, decoding: 'async', fetchpriority: 'high' }),
    h('button.back', { type: 'button', 'aria-label': t('back'), onclick: () => (history.length > 1 ? history.back() : S.go('/')) }, icon('arrowL')), h('h1', t('reel.title'))), list);
  list.append(...skeletons(1));
  const [r, lk] = await Promise.all([S.sb.from('reel_feed').select('*').order('created_at', { ascending: false }).limit(20), S.user ? S.sb.from('reel_likes').select('reel_id') : { data: [] }]);
  if (!ctx.alive()) return; clear(list);
  if (r.error) return list.append(errorBox(() => S.go('/reels')));
  if (!r.data.length) return list.append(empty('video', t('reel.empty')));
  const liked = new Set((lk.data || []).map(x => x.reel_id)), counted = new Set();
  let muted = true; const videos = [];
  const io = new IntersectionObserver(es => es.forEach(e => {
    const v = e.target;
    if (e.isIntersecting && e.intersectionRatio >= 0.6) {
      v.dataset.want = '1'; v.muted = muted; if (v.src) v.play().catch(() => {});
      // views are counted once per logged-in person (patch_004); visitors simply watch
      if (S.user && !counted.has(v.dataset.id)) { counted.add(v.dataset.id); S.sb.rpc('reel_viewed', { p_id: v.dataset.id }).catch(() => {}); }
    } else { v.dataset.want = '0'; v.pause(); }
  }), { threshold: [0, 0.6] });
  ctx.cleanup(() => { io.disconnect(); videos.forEach(v => v.pause()); });

  r.data.forEach(x => {
    let on = liked.has(x.id), likes = x.likes_count;
    const v = withReelSrc(h('video', { loop: true, playsinline: true, preload: 'metadata', 'data-id': x.id, 'aria-label': x.caption }), x.video_path); v.muted = true; videos.push(v);
    const cnt = h('span', String(likes));
    const likeBtn = h('button' + (on ? '.on' : ''), { type: 'button', 'aria-label': t('like'), 'aria-pressed': String(on) }, icon('heart'));
    likeBtn.onclick = async () => {
      if (!S.user) return needLogin();
      const next = !on; likeBtn.disabled = true;
      const q = next ? await S.sb.from('reel_likes').insert({ reel_id: x.id, user_id: S.user.id }) : await S.sb.from('reel_likes').delete().eq('reel_id', x.id).eq('user_id', S.user.id);
      likeBtn.disabled = false;
      if (q.error && !/23505/.test(q.error.code)) return toast(errMsg(q.error), true);
      on = next; likes += next ? 1 : -1; cnt.textContent = String(likes); likeBtn.classList.toggle('on', on); likeBtn.setAttribute('aria-pressed', String(on));
    };
    const soundBtn = h('button', { type: 'button', 'aria-label': t('reel.sound') }, icon('mute'));
    soundBtn.onclick = () => { muted = !muted; videos.forEach(o => { o.muted = muted; }); list.querySelectorAll('.snd').forEach(b => { clear(b).append(icon(muted ? 'mute' : 'sound')); }); };
    soundBtn.classList.add('snd');
    list.append(h('article.reel', v,
      h('button.tap', { type: 'button', 'aria-label': 'Play / pause', onclick: () => (v.paused ? v.play().catch(() => {}) : v.pause()) }),
      h('div.shade', h('a', { href: `/scholar/${x.scholar_id}` }, x.scholar_name, ' ', verifiedBadge()), h('p', { dir: 'auto' }, x.caption)),
      h('div.side', h('div', likeBtn, cnt), soundBtn, h('button', { type: 'button', 'aria-label': t('report'), onclick: () => reportModal('reel', x.id) }, icon('flag')))));
    io.observe(v);
  });
}
