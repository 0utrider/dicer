const OWN = '[data-materialsettings^="dicer."], [data-labelinksettings^="dicer."]';

function choiceButtons(select) {
  const doc = select.ownerDocument;
  const group = doc.createElement('div');
  group.className = 'dicer-choices';
  group.setAttribute('role', 'group');
  const sync = () => {
    for (const button of group.children) {
      const on = button.dataset.value === select.value;
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', String(on));
    }
  };
  for (const option of select.options) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = option.textContent;
    button.dataset.value = option.value;
    button.addEventListener('click', () => {
      if (select.value === option.value) return;
      select.value = option.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
    });
    group.append(button);
  }
  select.dataset.dicerChoices = 'true';
  select.style.display = 'none';
  select.addEventListener('change', sync);
  select.after(group);
  sync();
  return sync;
}

const watched = new WeakMap();

function convert(root, syncs) {
  let added = 0;
  for (const box of root.querySelectorAll(OWN))
    for (const select of box.querySelectorAll('select:not([data-dicer-choices])')) {
      syncs.add(choiceButtons(select));
      added++;
    }
  return added;
}

export function buttonChoices(root, Observer = globalThis.MutationObserver) {
  if (!root?.querySelectorAll || watched.has(root)) return 0;
  const syncs = new Set();
  const added = convert(root, syncs);
  if (!added) return 0;
  watched.set(root, syncs);
  const later = () => setTimeout(() => syncs.forEach((sync) => sync()));
  for (const type of ['click', 'change', 'input', 'reset']) root.addEventListener(type, later);
  if (Observer)
    new Observer(() => convert(root, syncs)).observe(root, { childList: true, subtree: true });
  return added;
}

export function registerChoices(hooks = globalThis.Hooks) {
  hooks.on('renderDialogV2', (_app, element) => {
    buttonChoices(element);
  });
}
