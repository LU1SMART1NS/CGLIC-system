import { describe, expect, it, vi } from 'vitest';
import { mensagemDaLeitura, TEXTO_TEMPO_ESGOTADO } from '../mensagemDaLeitura';

describe('mensagemDaLeitura', () => {
  it('tempo esgotado do banco vira frase simples (a técnica vai para o console)', () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(mensagemDaLeitura(new Error('canceling statement due to statement timeout'))).toBe(TEXTO_TEMPO_ESGOTADO);
    expect(mensagemDaLeitura({ code: '57014', message: 'qualquer' })).toBe(TEXTO_TEMPO_ESGOTADO);
    expect(aviso).toHaveBeenCalled();
    aviso.mockRestore();
  });

  it('outras falhas passam como vieram; sem erro ou sem texto, o padrão', () => {
    expect(mensagemDaLeitura(new Error('Falha de comunicação com o servidor de dados.'))).toBe('Falha de comunicação com o servidor de dados.');
    expect(mensagemDaLeitura(null, 'Falha ao consultar.')).toBe('Falha ao consultar.');
    expect(mensagemDaLeitura(new Error(''), 'Falha ao consultar.')).toBe('Falha ao consultar.');
  });
});
