import type { HaDiscoveryAreaSummary, HaDiscoverySummary, HaEntityState } from '@home-dashboard/shared';
import type { HaBridgeSnapshot } from './types.js';

export function buildDiscoverySummary(snapshot: HaBridgeSnapshot): HaDiscoverySummary {
  const domainCounts: Record<string, number> = {};
  const areaMap = new Map<string, HaDiscoveryAreaSummary>();

  for (const area of snapshot.areas) {
    areaMap.set(area.area_id, {
      area,
      entityCount: 0,
      domains: {},
      entities: [],
    });
  }

  const unassignedEntities: HaEntityState[] = [];
  const sortedEntities = [...snapshot.entities].sort((a, b) =>
    a.entity_id.localeCompare(b.entity_id),
  );

  for (const entity of sortedEntities) {
    domainCounts[entity.domain] = (domainCounts[entity.domain] ?? 0) + 1;

    const areaEntry = entity.area_id ? areaMap.get(entity.area_id) : undefined;
    if (areaEntry) {
      areaEntry.entities.push(entity);
      areaEntry.entityCount += 1;
      areaEntry.domains[entity.domain] = (areaEntry.domains[entity.domain] ?? 0) + 1;
    } else {
      unassignedEntities.push(entity);
    }
  }

  const areas = [...areaMap.values()].sort((a, b) =>
    a.area.name.localeCompare(b.area.name, 'cs'),
  );

  return {
    connected: snapshot.status.connected,
    demoMode: snapshot.status.demoMode,
    haUrl: snapshot.status.haUrl,
    totalEntities: snapshot.entities.length,
    totalAreas: snapshot.areas.length,
    totalDevices: snapshot.devices.length,
    domainCounts,
    areas,
    unassignedEntities,
    generatedAt: new Date().toISOString(),
  };
}
