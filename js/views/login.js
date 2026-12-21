import { el, field, button, notice } from '../dom.js';
import { supabase } from '../supabase.js';

export function loginView(recovery, denied, retry) {
  const email = el('input', { type: 'email', autocomplete: 'username', required: true });
  const password = el('input', { type: 'password', autocomplete: recovery ? 'new-password' : 'current-password', required: true });
  const submit = el('button', { type: 'submit', class: 'primary' }, recovery ? 'Gem ny kode' : 'Log ind');
  const message = el('p', { role: 'status' });
  const form = el('form', { class: 'stack', onsubmit: async event => {
    event.preventDefault();
    submit.disabled = true;
    message.textContent = '';
    try {
      const result = recovery
        ? await supabase.auth.updateUser({ password: password.value })
        : await supabase.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
      if (result.error) {
        message.textContent = recovery ? 'Koden kunne ikke gemmes.' : 'Login mislykkedes. Tjek e-mail og kode.';
      } else {
        notice(recovery ? 'Din kode er gemt.' : '');
        await retry(false);
      }
    } finally { submit.disabled = false; }
  } }, recovery ? null : field('E-mail', email), field(recovery ? 'Ny kode' : 'Kode', password), submit, message);
  if (!recovery && !denied) form.append(button('Glemt kode', async () => {
    if (!email.reportValidity()) return;
    const redirectTo = new URL('./', location.href).href;
    const { error } = await supabase.auth.resetPasswordForEmail(email.value.trim(), { redirectTo });
    message.textContent = error ? 'Linket kunne ikke sendes. Prøv senere.' : 'Hvis kontoen findes, får du et link på e-mail.';
  }));
  return el('section', { class: 'panel login' },
    el('h1', {}, recovery ? 'Vælg en ny kode' : 'IdéHub'),
    denied ? el('div', {}, el('p', {}, 'Din bruger har ikke adgang til IdéHub endnu.'), button('Log ud', () => supabase.auth.signOut({ scope: 'local' }))) : form);
}
