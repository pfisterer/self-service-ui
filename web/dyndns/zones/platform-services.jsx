import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Stack, Switch, Text } from '@mantine/core';
import { useZonesApi } from '/dyndns/api-zones.jsx';
import { dyndnsKeys } from '/dyndns/query-keys.js';
import { useApiMutation } from '/helper/query-state.jsx';
import { useConfirm } from '/providers/confirm.jsx';

// usePlatformServices: the services of the platform a zone can be shared with (e.g. the Kubernetes service), and their label in the current language. They change only with a deployment, so the list is fetched once per session; a failure leaves it empty, which hides the switches instead of breaking the zone.
export function usePlatformServices() {
    const api = useZonesApi();
    const { i18n } = useTranslation();
    const query = useQuery({
        queryKey: dyndnsKeys.platformServices(),
        queryFn: () => api.listPlatformServices(),
        enabled: !!api,
        staleTime: Infinity,
    });
    const services = query.data ?? [];
    const de = (i18n.resolvedLanguage ?? 'de').startsWith('de');
    const label = (id) => {
        const s = services.find(x => x.id === id);
        return s ? (de ? s.label_de : s.label_en) : id;
    };
    return { services, label };
}

// PlatformServicesSection: one switch per platform service. Shown when the zone's rule allows platform sharing, or when the zone is already shared (so a share can always be ended, even after the rule switched it off). Any owner may switch.
export function PlatformServicesSection({ zoneName, shared = [], allowed = false }) {
    const { t } = useTranslation();
    const api = useZonesApi();
    const confirm = useConfirm();
    const { services, label } = usePlatformServices();
    const zoneKeys = [dyndnsKeys.zones(), dyndnsKeys.zone(zoneName)];

    const add = useApiMutation({
        mutationFn: (service) => api.addPlatformShare(zoneName, service),
        invalidates: zoneKeys,
    });
    const remove = useApiMutation({
        mutationFn: (service) => api.removePlatformShare(zoneName, service),
        invalidates: zoneKeys,
    });

    const visible = services.filter(s => allowed || shared.includes(s.id));
    if (visible.length === 0) return null;

    async function toggle(id, on) {
        if (on) {
            add.mutate(id);
            return;
        }
        const ok = await confirm({
            title: t('dyndns.zoneDetail.platformOffTitle', { service: label(id) }),
            confirmLabel: t('dyndns.zoneDetail.platformOffConfirm'),
            message: t('dyndns.zoneDetail.platformOffMessage', { service: label(id) }),
        });
        if (ok) remove.mutate(id);
    }

    const busy = add.isPending || remove.isPending;
    return (
        <Stack gap={6}>
            <Text size="sm" fw={500}>{t('dyndns.zoneDetail.platformTitle')}</Text>
            {visible.map(s => (
                <Switch
                    key={s.id}
                    size="sm"
                    checked={shared.includes(s.id)}
                    disabled={busy || (!allowed && !shared.includes(s.id))}
                    onChange={(e) => toggle(s.id, e.currentTarget.checked)}
                    label={t('dyndns.zoneDetail.platformSwitch', { service: label(s.id) })}
                    description={t('dyndns.zoneDetail.platformHint', { service: label(s.id) })}
                />
            ))}
        </Stack>
    );
}
