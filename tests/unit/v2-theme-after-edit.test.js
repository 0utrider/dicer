import { describe, expect, it, vi } from 'vitest';
import { afterEdit } from '../../src/v2/themes/browser.js';

describe('afterEdit', () => {
  it('puts an updated theme on your dice', async () => {
    const theme = { id: 'user.u1.gm', name: 'GM theme' };
    const load = vi.fn(async () => theme);
    const use = vi.fn(async () => {});
    const refresh = vi.fn();
    await afterEdit('user.u1.gm', 'update', { load, use, refresh });
    expect(load).toHaveBeenCalledWith('user.u1.gm');
    expect(use).toHaveBeenCalledWith(theme);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('leaves your dice alone when a copy is saved', async () => {
    const load = vi.fn();
    const use = vi.fn();
    const refresh = vi.fn();
    await afterEdit('user.u1.new', 'mine', { load, use, refresh });
    await afterEdit('world.new', 'world', { load, use, refresh });
    expect(use).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('does nothing more when the theme is gone', async () => {
    const use = vi.fn();
    await afterEdit('user.u1.gone', 'update', { load: async () => null, use, refresh: () => {} });
    expect(use).not.toHaveBeenCalled();
  });
});
