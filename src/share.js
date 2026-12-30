// Hands a text to the player: the share sheet on a phone, the clipboard elsewhere. Phones can refuse either one
// without saying why, so unless one clearly worked, the text is also put on the page to copy by hand.
export async function shareText(button, title, text, phone) {
  if (phone && navigator.share) { try { await navigator.share({ title, text }); button.textContent = 'Shared'; return; } catch { /* closed or refused */ } }
  let copied = false; try { await navigator.clipboard.writeText(text); copied = true; } catch { /* not allowed */ }
  button.textContent = copied ? 'Copied. Paste it in the chat' : 'Press and hold the text to copy it'; if (copied && !phone) return;
  let box = button.parentElement.querySelector('textarea'); if (!box) { box = document.createElement('textarea'); box.readOnly = true; box.rows = 6; box.setAttribute('aria-label', title); button.after(box); } box.value = text; if (!copied) { box.focus(); box.select(); }
}
