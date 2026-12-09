import { afterEach, describe, expect, it, vi } from 'vitest';
import { hojeEmBrasilia } from '../fiscalizacao';

describe('hojeEmBrasilia', () => {
  afterEach(() => vi.useRealTimers());

  it('dá o dia de Brasília, não o de Greenwich', () => {
    expect(hojeEmBrasilia(new Date('2026-12-10T01:30:00Z'))).toBe('2026-12-09');
    expect(hojeEmBrasilia(new Date('2026-12-10T03:00:00Z'))).toBe('2026-12-10');
  });

  it('sem argumento, acompanha o relógio e vira o dia no minuto seguinte', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T02:59:30Z'));
    expect(hojeEmBrasilia()).toBe('2026-12-09');
    expect(hojeEmBrasilia()).toBe('2026-12-09');
    vi.setSystemTime(new Date('2026-12-10T03:00:05Z'));
    expect(hojeEmBrasilia()).toBe('2026-12-10');
  });
});
