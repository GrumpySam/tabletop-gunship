// Hands a text to the player: the share sheet on a phone, the clipboard elsewhere, or a box to copy from by hand.
export async function shareText(button, title, text, phone) {
  // On a phone this opens the usual share sheet: send it to yourself, or straight into the chat app.
  if (phone && navigator.share) { try { await navigator.share({ title, text }); button.textContent = 'Shared'; return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied. Paste it in the chat'; }
  catch { let box = button.parentElement.querySelector('textarea'); if (!box) { box = document.createElement('textarea'); box.readOnly = true; box.rows = 6; box.setAttribute('aria-label', title); button.after(box); } box.value = text; box.focus(); box.select(); button.textContent = 'Press and hold the text to copy it'; }
}
