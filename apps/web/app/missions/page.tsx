'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AppShell } from '../../components/app-shell';
import { StateChip, missionChip, statusText } from '../../components/state-chip';
import { ApiRequestError, apiGet, apiPost, newIdempotencyKey } from '../../lib/api';
import { assetLabel, money } from '../../lib/format';
import type { Company, Mission, PendingApproval } from '../../lib/types';

const errorText = (error: unknown) => error instanceof ApiRequestError ? `${error.message} (${error.code})` : error instanceof Error ? error.message : 'Something went wrong';

function CompanySetup({ onCreated }: { onCreated: (company: Company) => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { company } = await apiPost<{ company: Company }>('/v1/companies', { name }, key.current);
      key.current = newIdempotencyKey();
      onCreated(company);
    } catch (caught) { setError(errorText(caught)); } finally { setBusy(false); }
  }
  return (
    <section className="panel pad">
      <h2>Set up your company</h2>
      <p className="muted">Missions, budgets and approvals belong to a company. You will be its owner.</p>
      <form onSubmit={submit} className="row">
        <input className="field grow" aria-label="Company name" placeholder="Company name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="button button--primary" disabled={busy}>Create company</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function MissionForm({ companyId, onCreated }: { companyId: string; onCreated: (mission: Mission) => void }) {
  const [objective, setObjective] = useState('');
  const [maxBudget, setMaxBudget] = useState('0.5');
  const [maxAutoPayment, setMaxAutoPayment] = useState('0.15');
  const [maxPaidCalls, setMaxPaidCalls] = useState(4);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { mission } = await apiPost<{ mission: Mission }>('/v1/missions', { companyId, objective, maxBudget, maxAutoPayment, maxPaidCalls }, key.current);
      key.current = newIdempotencyKey();
      setObjective('');
      onCreated(mission);
    } catch (caught) { setError(errorText(caught)); } finally { setBusy(false); }
  }
  return (
    <section className="panel pad">
      <h2>New mission</h2>
      <p className="muted">ATLAS plans research → analysis → audio, hires providers from the registry and pays them within these limits.</p>
      <form onSubmit={submit} className="stack">
        <label>Objective
          <textarea required minLength={10} maxLength={4000} value={objective} onChange={(e) => setObjective(e.target.value)}
            placeholder="Map the competitor landscape for AI meeting-notes tools for small agencies and find an underserved angle." />
        </label>
        <div className="grid3">
          <label>Budget cap<input className="field" inputMode="decimal" required value={maxBudget} onChange={(e) => setMaxBudget(e.target.value)} /></label>
          <label>Auto-approve up to<input className="field" inputMode="decimal" required value={maxAutoPayment} onChange={(e) => setMaxAutoPayment(e.target.value)} /></label>
          <label>Max paid calls<input className="field" type="number" min={1} max={10} required value={maxPaidCalls} onChange={(e) => setMaxPaidCalls(Number(e.target.value))} /></label>
        </div>
        <p className="muted small">Amounts are in the mission asset (devnet USDC or a devnet test token; fixture mode simulates payments). Payments above the auto-approve limit wait for you.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div><button className="button button--primary" disabled={busy}>{busy ? 'Creating…' : 'Create mission'}</button></div>
      </form>
    </section>
  );
}

function MissionsWorkspace() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [approvals, setApprovals] = useState<PendingApproval[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<{ companies: Company[] }>('/v1/companies').then(({ companies: list }) => {
      setCompanies(list);
      setCompanyId((current) => current ?? list[0]?.id ?? null);
    }, (caught: unknown) => setError(errorText(caught)));
  }, []);

  const refresh = useCallback(async () => {
    if (!companyId) return;
    try {
      const [m, a] = await Promise.all([
        apiGet<{ missions: Mission[] }>(`/v1/missions?companyId=${companyId}`),
        apiGet<{ approvals: PendingApproval[] }>(`/v1/approvals?companyId=${companyId}`),
      ]);
      setMissions(m.missions);
      setApprovals(a.approvals);
      setError(null);
    } catch (caught) { setError(errorText(caught)); }
  }, [companyId]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  if (error && !companies) return <p className="error" role="alert">{error}</p>;
  if (!companies) return <p className="muted" role="status">Loading…</p>;
  if (!companies.length || !companyId) {
    return <CompanySetup onCreated={(company) => { setCompanies([company]); setCompanyId(company.id); }} />;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Missions</h1>
          <p className="page-head__sub">Each mission has a hard budget. Payments are reserved atomically before any provider is called.</p>
        </div>
        {companies.length > 1 && (
          <select className="field" aria-label="Company" value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
            {companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
          </select>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {approvals.length > 0 && (
        <section className="panel pad attention">
          <h2>Waiting for your approval</h2>
          <ul className="list">
            {approvals.map((approval) => (
              <li key={approval.id}>
                <Link href={`/missions/${approval.missionId}`}>{approval.agentName} · {money(approval.amount.baseUnits, approval.amount.decimals)} {assetLabel(approval.amount.mint)}</Link>
                <span className="muted small"> — {approval.missionObjective.slice(0, 80)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="two-col">
        <MissionForm companyId={companyId} onCreated={(mission) => setMissions((list) => [mission, ...list])} />
        <section className="panel pad">
          <h2>Recent missions</h2>
          {missions.length === 0 ? <p className="muted">No missions yet.</p> : (
            <ul className="mission-list">
              {missions.map((mission) => (
                <li key={mission.id}>
                  <Link href={`/missions/${mission.id}`} className="mission-row">
                    <span className="mission-row__objective">{mission.objective}</span>
                    <span className="mission-row__meta">
                      <StateChip kind={missionChip(mission.status)} label={statusText(mission.status)} />
                      <StateChip kind={mission.mode === 'live' ? 'live' : 'fixture'} />
                      <span className="muted small">{money(mission.budget.spentBaseUnits, mission.budget.asset.decimals)} / {money(mission.budget.capBaseUnits, mission.budget.asset.decimals)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

export default function MissionsPage() {
  return <AppShell crumb={<strong>Missions</strong>}>{() => <MissionsWorkspace />}</AppShell>;
}
