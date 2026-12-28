import { describe, it, expect, vi } from 'vitest';
import { registerThemeSettings } from '../../src/v2/themes/choice.js';

function setup(own) {
  const configs = {};
  const settings = {
    register: (_m, key, config) => (configs[key] = config),
    get: () => own,
  };
  const choice = { onSetting: vi.fn() };
  registerThemeSettings(choice, settings);
  return { onChange: configs.theme.onChange, choice };
}

describe('the theme setting', () => {
  it("ignores another player's theme", () => {
    const { onChange, choice } = setup('dicer.ember');
    onChange('dicey.acid');
    expect(choice.onSetting).not.toHaveBeenCalled();
  });

  it('follows its own player', () => {
    const { onChange, choice } = setup('dicey.acid');
    onChange('dicey.acid');
    expect(choice.onSetting).toHaveBeenCalledWith('dicey.acid');
  });
});
