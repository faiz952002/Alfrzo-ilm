// Was the site opened by the app of the Play Store? The first address of the app says so (android/app/build.gradle), and it
// stays so in that window. A window of its own that a notification or a link opens later has no such address: there the
// note kept on the phone counts, but only without a browser's address bar, so Chrome on the same phone stays the website.
// What is different in the app: Premium cannot be bought there (Google wants its own billing for that), and no ad leads
// to a file from outside the store. Everything else is the same.
const KEY = 'askdeen.play';
export const IN_PLAY = (() => {
  try {
    const here = new URLSearchParams(location.search).get('source') === 'play' || document.referrer.startsWith('android-app://com.alfrzoilm.app');
    if (here) { sessionStorage.setItem(KEY, '1'); localStorage.setItem(KEY, '1'); }
    return here || sessionStorage.getItem(KEY) === '1' || (localStorage.getItem(KEY) === '1' && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches);
  } catch { return false; }
})();
