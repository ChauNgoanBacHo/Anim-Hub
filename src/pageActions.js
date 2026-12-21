// Move the existing controls so delegated handlers and live disabled-state updates stay intact.
const actions = {
  catalog: ['[data-do="cancel-catalog"]', '[data-do="create-catalog"]'],
  upload: ['[data-do="cancel-catalog"]', '[data-do="upload-all"]'],
};
let resizeObserver;
export function mountPageActions(app, module) {
  const page = app.querySelector('main.module-page, main.exporter-page');
  if (!page || page.querySelector('.page-action-footer')) return;
  resizeObserver?.disconnect();
  let footer;
  if (module === 'export') {
    footer = page.querySelector(':scope > footer');
    if (!footer) return;
    footer.classList.add('exporter-action-footer');
  } else {
    const buttons = (actions[module] || []).flatMap(selector => [...page.querySelectorAll(selector)]);
    if (!buttons.length) return;
    footer = document.createElement('footer');
    footer.setAttribute('aria-label', 'Thao tác trang');
    const controls = document.createElement('div');
    controls.className = 'page-action-buttons';
    for (const button of buttons) {
      const previous = button.parentElement;
      if (!button.className) button.classList.add("copy-sheet-action");
      controls.append(button);
      if (previous?.matches('.module-actions, .upload-controls') && !previous.children.length) previous.remove();
    }
    footer.append(controls);
    page.append(footer);
  }
  footer.classList.add('page-action-footer');
  page.classList.add('has-page-actions');
  const measure = () => page.style.setProperty('--page-actions-height', `${Math.ceil(footer.getBoundingClientRect().height)}px`);
  measure();
  resizeObserver = new ResizeObserver(measure);
  resizeObserver.observe(footer);
}
