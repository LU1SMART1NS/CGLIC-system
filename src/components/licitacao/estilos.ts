import type { CSSProperties } from 'react';

export const pagina: CSSProperties = { display: 'flex', flexDirection: 'column', gap: '1.25rem' };
export const fraco: CSSProperties = { fontSize: '0.78rem', color: 'var(--text-muted)' };
export const grade: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.8rem' };
export const tituloDeGrupo: CSSProperties = { fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)' };

/** Os erros das RPCs chegam como objeto com `message`, não como Error. */
export const mensagemDoErro = (e: unknown, padrao: string) => (e as { message?: string } | null)?.message || padrao;
