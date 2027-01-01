// Φωνητική ανάγνωση — μόνο με ελληνική μηχανή, μόνο με ρητή ενέργεια χρήστη.
let voice: SpeechSynthesisVoice | null = null;
export function voiceInfo(): { supported: boolean; greek: boolean; name: string | null } {
  const supported = 'speechSynthesis' in window;
  if (!supported) return { supported: false, greek: false, name: null };
  const vs = speechSynthesis.getVoices();
  voice = vs.find((v) => /el(-|_)?/i.test(v.lang)) || null;
  return { supported: true, greek: !!voice, name: voice ? voice.name : null };
}
export function speak(text: string): boolean {
  const vi = voiceInfo();
  if (!vi.supported || !vi.greek) return false;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice; u.lang = 'el-GR'; u.rate = 1;
  speechSynthesis.speak(u);
  return true;
}
export function stopSpeak() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }
if ('speechSynthesis' in window) { try { speechSynthesis.onvoiceschanged = () => voiceInfo(); } catch (e) {} }
