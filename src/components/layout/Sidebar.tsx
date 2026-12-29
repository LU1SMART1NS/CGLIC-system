import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { navigationConfig, filterNavigationByRole, type NavItem } from '../../config/navigation';
import { useSouPontoFocal } from '../../hooks/useSouPontoFocal';
import { useAuth } from '../../context/AuthContext';
import { useContagemVinculacao } from '../vinculacao/useContagemVinculacao';
import { useContagensExtras } from '../vinculacao/contagemExtras';
import { ContagensDaCarteira } from '../vinculacao/ContagensDaCarteira';
import { useContagemFinanceiro } from '../financeiro/useContagemFinanceiro';
import { useContagemGruposUasgs } from '../admin/useContagemGruposUasgs';
import { useContagemEmendas } from '../emendas/useContagemEmendas';
import { useContagemGruposBeneficiarios } from '../emendas/useContagemGruposBeneficiarios';
import { useContagemAtasAMontar } from '../atas/montar/useContagemAtasAMontar';
import { pendenciasDoMenu, type PendenciaDaArea } from './pendenciasDoMenu';
import { useContagemEmendasAContratar } from '../emendas/useContagemEmendasAContratar';
import { useContagemOrdemAEmitir } from '../fiscalizacao/useContagemOrdemAEmitir';
import { useContagemFiscalizacao } from '../fiscalizacao/useContagemFiscalizacao';

interface SidebarProps {
  /** 'rail' = trilha de ícones à esquerda (desktop); 'bottom' = barra inferior (celular). */
  mode?: 'rail' | 'bottom';
}

export function isItemActive(item: NavItem, pathname: string): boolean {
  if (item.excludePrefixes?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return false;
  }
  if (item.route && item.route === pathname) return true;
  if (item.matchPrefixes?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return true;
  return item.children?.some((child) => isItemActive(child, pathname)) ?? false;
}

export function isExactChildActive(item: NavItem, pathname: string): boolean {
  if (item.excludePrefixes?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return false;
  }
  if (item.route && item.route === pathname) return true;
  if (item.matchPrefixes?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return true;
  return false;
}

/**
 * Última página aberta em cada área (endereço com filtros da URL). Clicar na área no
 * menu volta para ela; vale enquanto a aba do navegador estiver aberta.
 */
const lastVisitByArea = new Map<string, string>();

/** Destino ao clicar na área: a última aba usada, se o perfil ainda a vê; senão a primeira. */
export function areaTarget(area: NavItem): string | undefined {
  const last = lastVisitByArea.get(area.id);
  if (last && area.children?.some((child) => child.route === last.split('?')[0])) return last;
  const entrada = area.entradaId ? area.children?.find((child) => child.id === area.entradaId) : undefined;
  return (entrada ?? area.children?.[0])?.route ?? area.route;
}

export function rememberAreaVisit(areas: NavItem[], pathname: string, search: string): void {
  for (const area of areas) {
    const child = area.children?.find((c) => c.route === pathname);
    if (child) {
      lastVisitByArea.set(area.id, `${pathname}${search}`);
      return;
    }
  }
}

const AreaItem: React.FC<{ area: NavItem; pathname: string; pendencia?: PendenciaDaArea; sub?: boolean }> = ({ area, pathname, pendencia, sub }) => {
  const active = isItemActive(area, pathname);
  const Icon = area.icon;
  // Com pendência, a área abre direto nela; sem pendência, na última página usada.
  const target = pendencia?.destino ?? areaTarget(area) ?? '/';
  const contagem = pendencia?.contagem;

  return (
    <div className={`app-rail-item${sub ? ' app-rail-sub' : ''}`}>
      <Link
        to={target}
        className="app-rail-link"
        data-active={active ? 'true' : undefined}
        aria-current={active ? 'page' : undefined}
      >
        {Icon && (
          <span className="app-rail-icon">
            <Icon size={sub ? 17 : 20} strokeWidth={active ? 2.2 : 1.8} />
          </span>
        )}
        <span className="app-rail-label">{area.label}</span>
        {contagem ? (
          <span
            className={`app-rail-count${pendencia?.vermelho ? ' app-rail-count--urgente' : ''}`}
            aria-label={`${contagem} ${contagem === 1 ? 'pendência' : 'pendências'}${pendencia?.vermelho ? `, ${pendencia.motivoVermelho ?? 'com prazo vencido ou erro'}` : ''}`}
            data-testid={`rail-count-${area.id}`}
          >
            {contagem > 999 ? '999+' : contagem}
          </span>
        ) : null}
      </Link>

    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({ mode = 'rail' }) => {
  const { role } = useAuth();
  const { pathname, search } = useLocation();
  // roleStatus 'loading' é tratado como role=null (só itens públicos aparecem
  // até a role real resolver) — mesmo princípio fail-closed do backend.
  const pontoFocal = useSouPontoFocal();
  const areas = useMemo(() => filterNavigationByRole(navigationConfig, role, pontoFocal), [role, pontoFocal]);
  const empenhos = useContagemVinculacao();
  const financeiro = useContagemFinanceiro();
  const extras = useContagensExtras();
  const gruposUasgs = useContagemGruposUasgs();
  const gruposBeneficiarios = useContagemGruposBeneficiarios();
  const emendas = useContagemEmendas();
  const atasAMontar = useContagemAtasAMontar();
  const emendasAContratar = useContagemEmendasAContratar();
  const ordemAEmitir = useContagemOrdemAEmitir();
  const fiscalizacao = useContagemFiscalizacao();
  const pendencias = useMemo(
    () => pendenciasDoMenu({ empenhos, financeiro, extras, gruposUasgs, gruposBeneficiarios, emendas, atasAMontar, emendasAContratar, ordemAEmitir, fiscalizacao }),
    [empenhos, financeiro, extras, gruposUasgs, gruposBeneficiarios, emendas, atasAMontar, emendasAContratar, ordemAEmitir, fiscalizacao]
  );

  // Registra antes de montar os links, para o da área atual já apontar para a página aberta (idempotente).
  rememberAreaVisit(areas, pathname, search);

  const top = areas.filter((area) => area.placement !== 'bottom');
  const bottom = areas.filter((area) => area.placement === 'bottom');

  return (
    <nav aria-label="Navegação principal" className={mode === 'rail' ? 'app-rail' : 'app-bottom-nav'}>
      {mode === 'rail' && (
        <Link to="/" className="app-rail-brand" aria-label="ComprasSUSP, página inicial">
          <span>Compras</span>SUSP
        </Link>
      )}
      {top.filter((area) => !area.parentId).map((area) => {
        // Subitens (Atas e Contratos › Alocação · Vínculos · Financeiro, pedido de 12/11/2026): no desktop só aparecem
        // dentro da área, num bloco com a área-mãe; na barra inferior do celular continuam lado a lado, como antes.
        const subs = top.filter((s) => s.parentId === area.id);
        const item = <AreaItem key={area.id} area={area} pathname={pathname} pendencia={pendencias[area.id]} />;
        if (subs.length === 0 || mode !== 'rail') return [item, ...subs.map((s) => <AreaItem key={s.id} area={s} pathname={pathname} pendencia={pendencias[s.id]} />)];
        const aberto = isItemActive(area, pathname) || subs.some((s) => isItemActive(s, pathname));
        // Fora da área os subitens ficam escondidos: a área-mãe mostra a soma dos números (vermelho se algum for) e o
        // clique leva à primeira pendência, na ordem do menu.
        const doBloco = [pendencias[area.id], ...subs.map((s) => pendencias[s.id])].filter((p): p is PendenciaDaArea => Boolean(p?.contagem));
        const soma: PendenciaDaArea | undefined = doBloco.length
          ? {
              contagem: doBloco.reduce((t, p) => t + p.contagem, 0),
              vermelho: doBloco.some((p) => p.vermelho),
              motivoVermelho: doBloco.find((p) => p.vermelho)?.motivoVermelho,
              destino: doBloco[0].destino
            }
          : undefined;
        return (
          <div key={area.id} className="app-rail-group" data-aberto={aberto ? 'true' : undefined}>
            <AreaItem area={area} pathname={pathname} pendencia={aberto ? pendencias[area.id] : soma} />
            {aberto && subs.map((s) => <AreaItem key={s.id} area={s} pathname={pathname} pendencia={pendencias[s.id]} sub />)}
          </div>
        );
      })}
      <ContagensDaCarteira />
      {mode === 'rail' && <div className="app-rail-spacer" />}
      {bottom.map((area) => <AreaItem key={area.id} area={area} pathname={pathname} pendencia={pendencias[area.id]} />)}
    </nav>
  );
};
