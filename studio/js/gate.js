// The studio's door: a simple password, remembered on each computer.
// Only a PBKDF2 fingerprint of the password is kept here, never the password.
// This keeps visitors out of the studio; her patterns stay on her own computer.
const SALT = 'tinna-studio-v1', ROUNDS = 200000;
const KEY = 'ad577c72321ca121c220b638feab526423dd75964485d0d813c2ca7d497adc45';
const STORE = 'tinna.studio.key';

async function fingerprint(pw) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(SALT), iterations: ROUNDS, hash: 'SHA-256' }, k, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function open() {
  document.getElementById('gate')?.remove();
  document.documentElement.classList.remove('locked');
  import('./app.js?v=28');
}
if (localStorage.getItem(STORE) === KEY) open();
else {
  const form = document.getElementById('gateForm'), input = document.getElementById('gatePw'), msg = document.getElementById('gateMsg');
  document.getElementById('gate').hidden = false;
  input.focus();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    msg.textContent = '';
    form.classList.add('busy');
    const ok = (await fingerprint(input.value)) === KEY;
    form.classList.remove('busy');
    if (ok) { localStorage.setItem(STORE, KEY); open(); return; }
    msg.textContent = 'That’s not it — try again.';
    form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
    input.select();
  });
}
