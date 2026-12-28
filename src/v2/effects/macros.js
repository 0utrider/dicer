import { effectSetting } from './settings.js';

const ONCE_MS = 5000;

export function createMacroRunner({
  game = () => globalThis.game,
  fromUuid = (uuid) => globalThis.fromUuid?.(uuid),
  now = () => performance.now(),
  warn = console.warn,
} = {}) {
  const ran = new Map();
  const warned = new Set();
  const allowed = () => effectSetting('triggerMacros', game()) !== false;

  return function run(rule, die, { messageId = null, source = 'theme' } = {}) {
    const macro = typeof rule?.macro === 'string' && rule.macro ? rule.macro : null;
    const me = game()?.user?.id;
    if (!macro || !me || die?.userId !== me || !allowed()) return false;
    const t = now();
    for (const [k, at] of ran) if (t - at > ONCE_MS) ran.delete(k);
    const key = `${messageId ?? ''}|${source}|${rule.id}`;
    if (ran.has(key)) return false;
    ran.set(key, t);
    Promise.resolve()
      .then(() => fromUuid(macro))
      .then((doc) => {
        if (typeof doc?.execute !== 'function') throw new Error(`no macro ${macro}`);
        return doc.execute({
          dicer: { value: die.value, type: die.dsnType ?? die.type, ruleId: rule.id },
        });
      })
      .catch((err) => {
        if (warned.has(macro)) return;
        warned.add(macro);
        warn(`Dicer: trigger macro ${macro} failed`, err);
      });
    return true;
  };
}
