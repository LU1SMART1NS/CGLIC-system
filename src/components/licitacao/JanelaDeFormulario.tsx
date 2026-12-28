import React from 'react';
import { Modal } from '../../design-system/components/Modal';
import { ActionButton, AppButton, NoticeBar } from '../../design-system';

/** Janela com formulário: Enter salva, o erro da gravação aparece dentro dela e nada fecha enquanto grava. */
export const JanelaDeFormulario: React.FC<{
  titulo: string;
  sub?: React.ReactNode;
  rotulo: string;
  gravando: boolean;
  erro: string | null;
  onSalvar: () => void;
  onClose: () => void;
  extra?: React.ReactNode;
  testId: string;
  children: React.ReactNode;
}> = ({ titulo, sub, rotulo, gravando, erro, onSalvar, onClose, extra, testId, children }) => {
  const id = React.useId();
  return (
    <Modal isOpen onClose={onClose} dismissible={!gravando} title={titulo} subtitle={sub} size="lg" testId={testId}
      footer={<>
        {extra}
        <ActionButton action="cancelar" type="button" onClick={onClose} disabled={gravando} />
        <AppButton type="submit" form={id} variant="primary" disabled={gravando} data-testid={`${testId}-salvar`}>{gravando ? 'Gravando...' : rotulo}</AppButton>
      </>}>
      <form id={id} noValidate onSubmit={(e) => { e.preventDefault(); if (!gravando) onSalvar(); }} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        {children}
        {erro && <NoticeBar tone="danger" testId={`${testId}-erro`}>{erro}</NoticeBar>}
      </form>
    </Modal>
  );
};
