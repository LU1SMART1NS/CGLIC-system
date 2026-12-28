import type React from 'react';

export const pilha: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: '1rem' };
export const linhaDeBotoes: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' };
export const gradeDeCampos: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.75rem', alignItems: 'start' };
export const texto: React.CSSProperties = { margin: 0, fontSize: '0.85rem', color: '#475569', lineHeight: 1.5 };
