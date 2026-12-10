'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { FullAnalysisResult } from '@/lib/agents';
import type { CalibrationData, PortfolioPlan } from '@/lib/portfolio';
import type { Verified } from '@/lib/types';
import MarketPulseStrip from './MarketPulseStrip';
import AppShell from './terminal/AppShell';
import CalibrationAuditView from './terminal/CalibrationAuditView';
import MarketShockView from './terminal/MarketShockView';
import PortfolioRiskView from './terminal/PortfolioRiskView';
import ResearchDeskView from './terminal/ResearchDeskView';
import SourceInspectorDrawer from './terminal/SourceInspectorDrawer';
import {
  SHOCK_PRESETS,
  type FeedInjectionResponse,
  type HealthMode,
  type InspectedCitationState,
  type InspectedDocPayload,
  type WorkspaceId,
} from './terminal/types';

export default function SignalDeskApp() {
  const [activeTab, setActiveTab] = useState<WorkspaceId>('research');
  const [selectedTicker, setSelectedTicker] = useState<string>('RELIANCE');
  const [analysis, setAnalysis] = useState<FullAnalysisResult | null>(null);
  const [loadingAnalysis, setLoadingAnalysis] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [inspectedDoc, setInspectedDoc] = useState<InspectedCitationState | null>(null);
  const [loadingDoc, setLoadingDoc] = useState<boolean>(false);

  const [shockCompany, setShockCompany] = useState<string>('RELIANCE');
  const [shockText, setShockText] = useState<string>(SHOCK_PRESETS[2].text);
  const [shockSourceUrl, setShockSourceUrl] = useState<string>('');
  const [submittingShock, setSubmittingShock] = useState<boolean>(false);
  const [shockError, setShockError] = useState<string | null>(null);
  const [shockHistory, setShockHistory] = useState<FeedInjectionResponse[]>([]);

  const [portfolio, setPortfolio] = useState<PortfolioPlan | null>(null);
  const [loadingPortfolio, setLoadingPortfolio] = useState<boolean>(false);
  const [portfolioError, setPortfolioError] = useState<string | null>(null);
  const [capitalInr, setCapitalInr] = useState<number>(1000000);
  const [calibration, setCalibration] = useState<CalibrationData | null>(null);
  const [healthMode, setHealthMode] = useState<HealthMode>('safe');
  const analysisAbortRef = useRef<AbortController | null>(null);

  const loadAnalysis = useCallback(async (ticker: string) => {
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;
    setLoadingAnalysis(true);
    setAnalysisError(null);
    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company: ticker }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        const payload = await resp.json().catch(() => ({}));
        throw new Error(payload.error || `Analysis request failed (${resp.status})`);
      }
      const data = (await resp.json()) as FullAnalysisResult;
      setAnalysis(data);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setAnalysisError(
        error instanceof Error ? error.message : 'Unable to load company analysis.'
      );
    } finally {
      if (!controller.signal.aborted) setLoadingAnalysis(false);
    }
  }, []);

  const loadPortfolio = useCallback(async (cap: number) => {
    setLoadingPortfolio(true);
    setPortfolioError(null);
    try {
      const resp = await fetch('/api/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ capital_inr: cap }),
      });
      if (!resp.ok) {
        const payload = await resp.json().catch(() => ({}));
        throw new Error(payload.error || `Portfolio request failed (${resp.status})`);
      }
      const data = (await resp.json()) as PortfolioPlan;
      setPortfolio(data);
    } catch (error) {
      setPortfolioError(
        error instanceof Error ? error.message : 'Unable to build the paper portfolio.'
      );
    } finally {
      setLoadingPortfolio(false);
    }
  }, []);

  const loadCalibration = useCallback(async () => {
    try {
      const resp = await fetch('/api/calibration');
      if (!resp.ok) throw new Error(`Calibration request failed (${resp.status})`);
      setCalibration((await resp.json()) as CalibrationData);
    } catch {
      setCalibration(null);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadAnalysis(selectedTicker);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedTicker, loadAnalysis]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCalibration();
      void loadPortfolio(1000000);
      void fetch('/api/health')
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { mode?: HealthMode } | null) => {
          if (data?.mode) setHealthMode(data.mode);
        })
        .catch(() => {});
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCalibration, loadPortfolio]);

  async function openCitation(docId: string, highlightQuote?: string, claim?: Verified) {
    setLoadingDoc(true);
    try {
      const resp = await fetch(`/api/docs/${encodeURIComponent(docId)}`);
      if (resp.ok) {
        const doc = (await resp.json()) as InspectedDocPayload;
        setInspectedDoc({ doc, highlightQuote, claim });
      }
    } finally {
      setLoadingDoc(false);
    }
  }

  async function handleInjectShock(e: React.FormEvent) {
    e.preventDefault();
    if (!shockText.trim()) return;
    setSubmittingShock(true);
    setShockError(null);
    try {
      const resp = await fetch('/api/feed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: shockCompany,
          text: shockText,
          ...(shockSourceUrl.trim() ? { source_url: shockSourceUrl.trim() } : {}),
        }),
      });
      const payload = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(payload.error || `Feed verification failed (${resp.status})`);
      }
      const res = payload as FeedInjectionResponse;
      setShockHistory((prev) => [res, ...prev]);
      if (res.updated_analysis.company === selectedTicker) {
        setAnalysis(res.updated_analysis);
      }
    } catch (error) {
      setShockError(
        error instanceof Error ? error.message : 'The feed item could not be evaluated.'
      );
    } finally {
      setSubmittingShock(false);
    }
  }

  function applyPreset(idx: number) {
    const p = SHOCK_PRESETS[idx];
    setShockCompany(p.company);
    setShockText(p.text);
    setShockSourceUrl('');
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        selectedTicker={selectedTicker}
        healthMode={healthMode}
        analysisMode={analysis?.mode}
        loadingAnalysis={loadingAnalysis}
        onRerunAnalysis={() => void loadAnalysis(selectedTicker)}
        pulseStrip={<MarketPulseStrip selectedTicker={selectedTicker} />}
      >
        {activeTab === 'research' && (
          <ResearchDeskView
            selectedTicker={selectedTicker}
            onSelectTicker={setSelectedTicker}
            analysis={analysis}
            loadingAnalysis={loadingAnalysis}
            analysisError={analysisError}
            onRerun={() => void loadAnalysis(selectedTicker)}
            onOpenCitation={(docId, quote, claim) => void openCitation(docId, quote, claim)}
          />
        )}

        {activeTab === 'shock' && (
          <MarketShockView
            shockCompany={shockCompany}
            onChangeCompany={setShockCompany}
            shockText={shockText}
            onChangeText={setShockText}
            shockSourceUrl={shockSourceUrl}
            onChangeSourceUrl={setShockSourceUrl}
            submittingShock={submittingShock}
            shockError={shockError}
            shockHistory={shockHistory}
            onApplyPreset={applyPreset}
            onSubmitShock={(e) => void handleInjectShock(e)}
            onOpenUpdatedThesis={(item) => {
              setSelectedTicker(item.updated_analysis.company);
              setAnalysis(item.updated_analysis);
              setActiveTab('research');
            }}
          />
        )}

        {activeTab === 'portfolio' && (
          <PortfolioRiskView
            portfolio={portfolio}
            loadingPortfolio={loadingPortfolio}
            portfolioError={portfolioError}
            capitalInr={capitalInr}
            onChangeCapitalInr={setCapitalInr}
            onRebalance={(cap) => void loadPortfolio(cap)}
          />
        )}

        {activeTab === 'calibration' && <CalibrationAuditView calibration={calibration} />}
      </AppShell>

      <SourceInspectorDrawer
        inspectedDoc={inspectedDoc}
        loadingDoc={loadingDoc}
        analysis={analysis}
        onClose={() => setInspectedDoc(null)}
      />
    </>
  );
}