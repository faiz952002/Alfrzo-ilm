import { S } from '../store.js';
import { t, langName, comma } from '../i18n.js';
import { h, icon, clear, debounce, cleanSearch } from '../ui.js';
import { pageTitle, skeletons, empty, errorBox, verifiedBadge } from '../components.js';
import { avatarEl } from '../avatar.js';
import { has018, stars } from '../ulama.js';
import '../i18n.search.js';
import { callNowReady, callNowButton } from '../callnow.js';

// /ulama - "Video Call with Ulama": the verified scholars (scholar_directory) with what helps to choose one:
// available now, languages, experience, rating. Booking happens on the scholar's page (/scholar/:id -> /consult/:id)
// exactly as before. A scholar who is available now also gets "Call now" (migration 019): a request the scholar
// accepts or declines. Before migration 018 / 019 the extra filters / the button are simply not shown.
export default async function ulama(view, ctx) {
  ctx.setTitle(t('ul.title'), t('ul.sub'));
  const q = h('input', { type: 'search', placeholder: t('ul.search'), 'aria-label': t('ul.search'), maxlength: 60 });
  const chips = h('div.chips'), list = h('div.ul-list');
  let avail = false, lang = '', sort = 'rating', term = '', city = ctx.query.get('city') || '', all = null;
  view.append(pageTitle(t('ul.title')), h('p.muted', { style: 'margin:-4px 0 10px' }, t('ul.sub')),
    h('form.searchbar', { role: 'search', style: 'margin:0 0 10px', onsubmit: e => e.preventDefault() }, icon('search', 'i'), q), chips, list);
  q.addEventListener('input', debounce(() => { term = cleanSearch(q.value).toLowerCase(); render(); }, 200));
  list.append(...skeletons(3));
  const [r, cn] = await Promise.all([S.sb.from('scholar_directory').select('*').order('answers_count', { ascending: false }), callNowReady()]);
  if (!ctx.alive()) return;
  if (r.error) { clear(list); list.append(errorBox(() => S.go('/ulama'))); return; }
  all = r.data || [];
  const extra = all.some(has018);
  const langs = [...new Set(all.flatMap(s => s.languages || []))].sort((a, b) => a.localeCompare(b));
  // 021: scholars may give their city (city level only); a city filter appears once any scholar has one
  const placeOf = s => [s.city, s.state].filter(Boolean).join(', ');
  const cityList = [...new Set(all.map(s => s.city).filter(Boolean))].sort((a, b) => a.localeCompare(b));

  function paint() {
    clear(chips);
    if (!extra) return;
    const chip = (label, on, fn, cls = '') => h('button.chip' + cls, { type: 'button', 'aria-pressed': String(on), onclick: () => { fn(); paint(); render(); } }, label);
    chips.append(chip([h('i.dot-live', { 'aria-hidden': 'true' }), t('ul.avail')], avail, () => { avail = !avail; }, '.avail'),
      chip(t('ul.all'), !lang, () => { lang = ''; }), ...langs.map(l => chip(langName(l), lang === l, () => { lang = lang === l ? '' : l; })),
      h('select.chip-sel', { 'aria-label': t('ul.sort'), onchange: e => { sort = e.target.value; render(); } },
        h('option', { value: 'rating', selected: sort === 'rating' }, t('ul.sort.rating')), h('option', { value: 'answers', selected: sort === 'answers' }, t('ul.sort.answers'))),
      ...(cityList.length ? [h('select.chip-sel.ul-city', { 'aria-label': t('city.city'), onchange: e => { city = e.target.value; render(); } },
        h('option', { value: '' }, t('city.all')), cityList.map(c => h('option', { value: c, selected: city === c }, c)))] : []));   // (append writes null as text)
  }
  function card(s) {
    // the whole card opens the profile (stretched name link); "Call now" is a separate button on top of it
    return h('div.card.ul-card', { 'data-id': s.id },
      h('div.ul-av', avatarEl(s), s.available_now ? h('i.ul-dot', { 'aria-hidden': 'true' }) : null),
      h('div.grow',
        h('a.ul-name.ul-link', { href: `/scholar/${s.id}` }, s.display_name, ' ', verifiedBadge()),
        s.available_now ? h('span.ul-live', t('ul.avail')) : null,
        has018(s) ? stars(s.rating_avg, s.reviews_count) : null,
        h('div.small.muted', s.specialties?.length ? s.specialties.join(' · ') : s.qualifications),
        h('div.small.ul-facts', [s.languages?.length ? [icon('globe', 'i'), s.languages.map(langName).join(comma())] : null,
          s.experience_years != null ? [icon('star', 'i'), t('ul.exp', { n: s.experience_years })] : null,
          placeOf(s) ? [icon('pin', 'i'), placeOf(s)] : null].filter(Boolean).map(x => h('span', x))),
        h('div.ul-acts', cn && s.available_now && s.id !== S.user?.id ? callNowButton(s) : null,
          h('span.btn.sm.ghost.ul-go', icon('video'), t('ul.book')))));
  }
  function render() {
    if (!all) return;   // typed before the list arrived: kept, applied when it arrives (not "no scholars")
    clear(list);
    if (!all.length) { list.append(empty('scholars', t('ul.empty'))); return; }
    let items = all.filter(s => (!avail || s.available_now) && (!city || s.city === city) && (!lang || (s.languages || []).includes(lang)) &&
      (!term || `${s.display_name} ${s.qualifications} ${(s.specialties || []).join(' ')} ${(s.languages || []).flatMap(l => [l, langName(l)]).join(' ')} ${s.education || ''} ${placeOf(s)}`.toLowerCase().includes(term)));
    items = items.sort((a, b) => (b.available_now ? 1 : 0) - (a.available_now ? 1 : 0)
      || (sort === 'rating' ? (b.rating_avg || 0) - (a.rating_avg || 0) || (b.reviews_count || 0) - (a.reviews_count || 0) : 0)
      || b.answers_count - a.answers_count);
    if (!items.length) { list.append(empty('search', t('ul.none'))); return; }
    items.forEach(s => list.append(card(s)));
  }
  paint(); render();
}
