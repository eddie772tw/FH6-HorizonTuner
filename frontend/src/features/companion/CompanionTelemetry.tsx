import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, TouchEvent } from 'react';
import TelemetryView from '../telemetry/TelemetryView';
import type { TelemetryCardId } from '../telemetry/components/TelemetryCardShell';
import { useSettings } from '../../context/SettingsContext';

interface CompanionCardConfig {
  id: TelemetryCardId;
  label: string;
  labelKey: string;
  titleKey: string;
}

const CARDS: readonly CompanionCardConfig[] = [
  { id: 'driver', label: 'Driver', labelKey: 'companion.cards.driver', titleKey: 'Driver Inputs & Engine' },
  { id: 'traces', label: 'Traces', labelKey: 'companion.cards.traces', titleKey: 'Live Telemetry Traces' },
  { id: 'dynamics', label: 'Dynamics', labelKey: 'companion.cards.dynamics', titleKey: 'Vehicle Dynamics Overview' },
  { id: 'tires', label: 'Tires', labelKey: 'companion.cards.tires', titleKey: 'Tire Grip & Status' },
  { id: 'suspension', label: 'Suspension', labelKey: 'companion.cards.suspension', titleKey: 'Suspension Travel' },
];

export default function CompanionTelemetry() {
  const { t } = useSettings();
  const idPrefix = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [card, setCard] = useState<TelemetryCardId>('driver');
  const start = useState<{ x: number; y: number } | null>(null);
  const cardIds = CARDS.map((c) => c.id);
  const index = cardIds.indexOf(card);
  const companionText = (english: string, key: string) => {
    const translated = t(key);
    return translated === key ? english : translated;
  };
  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const next = event.key === 'Home' ? 0
      : event.key === 'End' ? CARDS.length - 1
        : event.key === 'ArrowRight' ? (currentIndex + 1) % CARDS.length
          : event.key === 'ArrowLeft' ? (currentIndex + CARDS.length - 1) % CARDS.length
            : null;
    if (next === null) return;
    event.preventDefault();
    setCard(CARDS[next].id);
    tabRefs.current[next]?.focus();
  };
  const onTouchStart = (event: TouchEvent) => { if ((event.target as HTMLElement).closest('button,input,select,textarea')) return; start[1]({ x: event.touches[0].clientX, y: event.touches[0].clientY }); };
  const onTouchEnd = (event: TouchEvent) => { const origin = start[0]; if (!origin) return; const dx = event.changedTouches[0].clientX - origin.x; const dy = event.changedTouches[0].clientY - origin.y; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) setCard(cardIds[Math.max(0, Math.min(cardIds.length - 1, index + (dx < 0 ? 1 : -1)))]); start[1](null); };
  return <div className="companion-telemetry" data-card={card}>
    <div className="companion-card-picker workspace-tabs nav" role="tablist" aria-label={companionText('Telemetry cards', 'companion.telemetry_cards')}>
      {CARDS.map(({ id, label, labelKey, titleKey }, tabIndex) => (
        <button
          key={id}
          id={`${idPrefix}-tab-${id}`}
          ref={(element) => { tabRefs.current[tabIndex] = element; }}
          type="button"
          role="tab"
          aria-selected={card === id}
          aria-controls={`${idPrefix}-panel`}
          tabIndex={card === id ? 0 : -1}
          aria-label={`${companionText(label, labelKey)}: ${t(titleKey)}`}
          className={`nav-link ${card === id ? 'active' : ''}`}
          onKeyDown={(event) => onTabKeyDown(event, tabIndex)}
          onClick={() => setCard(id)}
        >
          {companionText(label, labelKey)}
        </button>
      ))}
    </div>
    <div
      id={`${idPrefix}-panel`}
      role="tabpanel"
      aria-labelledby={`${idPrefix}-tab-${card}`}
      tabIndex={0}
      className="companion-telemetry-content"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <TelemetryView focusedCard={card} pauseForDesktopOverlay={false} />
    </div>
  </div>;
}
