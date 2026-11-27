const printKey = 'belgrade-dorcol-1998';
const photoUrl = `${import.meta.env.BASE_URL}textures/story/dorcol-1998.webp`;

export function createCourierPhoto(ui) {
  const dialog = ui['courier-photo'];
  const note = ui['courier-photo-note'];
  const image = ui['courier-photo-image'];
  const open = ui['courier-open-photo'];
  const flip = ui['courier-flip-photo'];
  let savedPrint = false;
  try { savedPrint = localStorage.getItem(printKey) === '1'; } catch { /* Keep the print for this session. */ }
  open.hidden = !savedPrint;

  function showBack(back) {
    note.hidden = !back;
    image.hidden = back;
    flip.setAttribute('aria-pressed', String(back));
    flip.textContent = back ? 'See front' : 'Turn over';
  }

  open.addEventListener('click', () => {
    if (!savedPrint || dialog.open) return;
    if (!image.src) image.src = photoUrl;
    showBack(false);
    dialog.showModal();
  });
  flip.addEventListener('click', () => showBack(note.hidden));
  ui['courier-close-photo'].addEventListener('click', () => dialog.close());

  return {
    get open() { return dialog.open; },
    save() {
      savedPrint = true;
      open.hidden = false;
      try { localStorage.setItem(printKey, '1'); } catch { /* Keep the print for this session. */ }
    },
  };
}
