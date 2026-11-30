import React, { useCallback, useEffect, useState } from 'react';
import type { AppState, Priority, SupplierStatus } from '../shared/types/domain';
import type { ProcurementSection } from '../shared/engine/searchAlgorithm';
import { apiService, type ApiActionResponse } from '../shared/api/apiService';
import { LiquidChromeBackdrop } from '../shared/components/LiquidChromeBackdrop';
import { CrystalSpiralHero } from '../features/start-screen/CrystalSpiralHero';
import { ProcurementWebApp } from './WorkspaceShell';

const VALID_SECTIONS: ProcurementSection[] = [
  'orders-stock',
  'suppliers',
  'purchases',
  'plant-fefo',
  'quality-dispatch',
];

function getInitialScreen(): 'start' | 'app' {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'app') return 'app';
  } catch {
    // default to start screen
  }
  return 'start';
}

function getInitialSection(): ProcurementSection {
  try {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab') as ProcurementSection | null;
    if (tab && VALID_SECTIONS.includes(tab)) return tab;
  } catch {
    // default section
  }
  return 'orders-stock';
}

export default function App() {
  const [state, setState] = useState<AppState>(() => {
    const loaded = apiService.loadState();
    // Ensure supermarket seed items (MAT-007, MAT-008) exist if loading older localStorage
    if (!loaded.materials.some((m) => m.id === 'MAT-007')) {
      return apiService.resetSeedState().state;
    }
    return loaded;
  });
  const [screen, setScreen] = useState<'start' | 'app'>(() => getInitialScreen());
  const [activeSection, setActiveSection] = useState<ProcurementSection>(() => getInitialSection());
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    apiService.saveState(state);
  }, [state]);

  const applyResponse = useCallback((res: ApiActionResponse) => {
    setState(res.state);
    setToast({ ok: res.ok, message: res.message });
  }, []);

  const sceneKey = screen === 'start' ? 'start' : activeSection;

  return (
    <div
      className={`relative w-full bg-[#050507] text-[#F4F4F6] ${
        screen === 'start' ? 'h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Single persistent infinite-loop dark liquid backdrop adapting position & blur per screen */}
      <LiquidChromeBackdrop sceneKey={sceneKey} />

      {screen === 'start' ? (
        <CrystalSpiralHero
          onStart={() => {
            setScreen('app');
            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          }}
        />
      ) : (
        <ProcurementWebApp
          state={state}
          activeSection={activeSection}
          onChangeSection={(section) => {
            setActiveSection(section);
            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          }}
          toast={toast}
          onDismissToast={() => setToast(null)}
          onReturnToStart={() => setScreen('start')}
          onRegisterOrder={(payload: {
            id: string;
            version: number;
            supermarketName: string;
            destinationDC: string;
            requiredDate: string;
            priority: Priority;
            lines: { productId: string; sku: string; quantity: number; unitPrice: number }[];
            notes?: string;
          }) => applyResponse(apiService.registerOrder(state, payload))}
          onRunMrp={(orderId) => applyResponse(apiService.runMrpForOrder(state, orderId))}
          onAcceptProposedDate={(orderId) =>
            applyResponse(apiService.acceptProposedDate(state, orderId))
          }
          onReceiveLot={(payload) => applyResponse(apiService.receiveLot(state, payload))}
          onUpdateSupplier={(id, status: SupplierStatus, reason) =>
            applyResponse(apiService.updateSupplier(state, id, status, reason))
          }
          onRecordDelay={(id) => applyResponse(apiService.recordDelay(state, id))}
          onAdvanceRequisition={(reqId, action) =>
            applyResponse(apiService.advanceReq(state, reqId, action))
          }
          onExecuteProductionStep={(poId, step) =>
            applyResponse(apiService.runProductionStep(state, poId, step))
          }
          onResolveInspection={(inspId, decision, reason) =>
            applyResponse(apiService.resolveQuality(state, inspId, decision, reason))
          }
          onAdvanceCapa={(ncId) => applyResponse(apiService.advanceCapa(state, ncId))}
          onCreateASN={(payload) => applyResponse(apiService.transmitAsn(state, payload))}
          onAdvanceDispatch={(asnId) => applyResponse(apiService.advanceDispatch(state, asnId))}
        />
      )}
    </div>
  );
}
