import { CARRIER_PRESETS, CARRIER_TYPES } from '../core/carriers';
import type { CarrierType } from '../core/types';
import type { Locale } from '../i18n';

export function CarrierSelector({ value, locale, onChange, disabled }: {
  value: CarrierType;
  locale: Locale;
  onChange: (type: CarrierType) => void;
  disabled?: boolean;
}) {
  const label = locale === 'zh' ? '载体模型' : 'Carrier model';
  return <select
    title={label}
    aria-label={label}
    disabled={disabled}
    value={value}
    onChange={e => {
      onChange(e.currentTarget.value as CarrierType);
      e.currentTarget.blur();
    }}
    className="w-[116px] shrink-0 truncate rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] font-medium text-cyan-200 focus:border-cyan-500 focus:outline-none disabled:opacity-50"
  >
    {CARRIER_TYPES.map(type => <option key={type} value={type}>
      {locale === 'zh' ? CARRIER_PRESETS[type].nameZh : CARRIER_PRESETS[type].nameEn}
    </option>)}
  </select>;
}
