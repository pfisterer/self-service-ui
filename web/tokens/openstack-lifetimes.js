// The lifetimes offered, in hours; 'never' is no expiry (null in the request). An option above the configured maximum (maxTtlHours > 0) is disabled and "never" is not offered at all, because the server refuses both.
const LIFETIMES = [{ value: 'never', key: 'never' }, { value: '24', key: 'day1' }, { value: '720', key: 'days30' }, { value: '2160', key: 'days90' }];
export const DEFAULT_LIFETIME = '720';

export function lifetimeOptions(maxTtlHours, t = (k) => k) {
    const max = maxTtlHours > 0 ? maxTtlHours : 0;
    return LIFETIMES
        .filter(l => !(max && l.value === 'never'))
        .map(l => ({ value: l.value, label: t(`projects.osCredentials.lifetime.${l.key}`), disabled: !!max && l.value !== 'never' && Number(l.value) > max }));
}

export const lifetimeHours = (value) => (value === 'never' ? null : Number(value));
