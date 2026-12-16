import { AreaKpiCard } from './AreaKpiCard';
import {
  dailyCollectionSeries,
  formatMoneyMinor,
  type CollectionFact,
} from '../../../../lib/owner-operations/collection-series';
import { s89KpiEn as messages } from '../../../../lib/i18n/messages/s89-kpi.en';

const facts: CollectionFact[] = [
  { day: '2026-12-01', amount_minor: '7200', currency: 'USD' },
  { day: '2026-12-03', amount_minor: '12500', currency: 'USD' },
];
const copy = {
  valueLoading: messages['s89.kpi.value.loading'],
  valueUnavailable: messages['s89.kpi.value.unavailable'],
  valueEmpty: messages['s89.kpi.value.empty'],
  historyUnavailable: messages['s89.kpi.history.unavailable'],
  historyTableLabel: messages['s89.kpi.history.table'],
  dayLabel: messages['s89.kpi.history.day'],
  amountLabel: messages['s89.kpi.history.amount'],
};

export function AreaKpiFidelityDemo() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <AreaKpiCard
        id="demo-collections"
        label={messages['s89.kpi.collections']}
        period={messages['s89.kpi.period.thisMonth']}
        value={formatMoneyMinor('19700', 'USD', 'en')}
        valueState="ready"
        icon="collections"
        locale="en"
        currency="USD"
        history={dailyCollectionSeries(
          facts,
          '2026-12-01',
          '2026-12-04',
          'USD',
        )}
        copy={copy}
      />
      <AreaKpiCard
        id="demo-clients"
        label={messages['s89.kpi.clients']}
        period={messages['s89.kpi.period.last30Days']}
        value="3"
        valueState="ready"
        icon="clients"
        locale="en"
        history={null}
        copy={copy}
      />
      <AreaKpiCard
        id="demo-checkins"
        label={messages['s89.kpi.checkinsReady']}
        period={messages['s89.kpi.period.last30Days']}
        value="2"
        valueState="ready"
        icon="checkins"
        locale="en"
        history={null}
        copy={copy}
      />
    </div>
  );
}
