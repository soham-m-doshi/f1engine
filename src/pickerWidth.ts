/**
 * Round pickers dropped the word "Round " from each option (Soham, I-056), but only the words were to
 * change, not the box: this fixes the picker's width at the width it had with the word, measured on a
 * hidden copy once the fonts have loaded. The CSS max-width still caps it on a phone, as before.
 */
export async function keepWidthWithPrefix(picker: HTMLSelectElement, prefix = "Round "): Promise<void> {
  // Load the picker's own font first: fonts load only once used, so `fonts.ready` alone can measure the fallback.
  const style = getComputedStyle(picker);
  await document.fonts?.load(`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`).catch(() => undefined);
  const copy = picker.cloneNode(true) as HTMLSelectElement;
  copy.removeAttribute("id");
  copy.setAttribute("aria-hidden", "true");
  copy.tabIndex = -1;
  copy.style.cssText = "position: fixed; left: -10000px; top: 0; visibility: hidden; width: auto;";
  for (const option of copy.options) option.text = `${prefix}${option.text}`;
  document.body.append(copy);
  const width = copy.getBoundingClientRect().width;
  copy.remove();
  if (width > 0) picker.style.width = `${width}px`;
}
