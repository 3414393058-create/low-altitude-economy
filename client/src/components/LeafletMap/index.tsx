import { useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import type { Drone, Mission, Position, Telemetry } from '../../types';

interface Props {
  drones: Drone[];
  missions: Mission[];
  telemetryMap: Map<string, Telemetry>;
  startPoint: Position | null;
  endPoint: Position | null;
  mapMode: 'view' | 'pick-start' | 'pick-end';
  onMapClick: (pos: Position) => void;
  onDroneClick: (droneId: string) => void;
  missionsTelemetry: Map<string, Telemetry>;
}

const DEFAULT_CENTER: [number, number] = [39.9087, 116.3974];

export function LeafletMap({
  drones, missions, telemetryMap, startPoint, endPoint, mapMode,
  onMapClick, onDroneClick, missionsTelemetry,
}: Props) {
  const mapRef = useRef<L.Map | null>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const droneMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const flightLinesRef = useRef<Map<string, { flown: L.Polyline; remaining: L.Polyline }>>(new Map());
  const startMarkerRef = useRef<L.Marker | null>(null);
  const endMarkerRef = useRef<L.Marker | null>(null);
  const initializedRef = useRef(false);
  const mapModeRef = useRef(mapMode);
  mapModeRef.current = mapMode;
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;
  const onDroneClickRef = useRef(onDroneClick);
  onDroneClickRef.current = onDroneClick;

  useEffect(() => {
    if (!mapContainerRef.current || initializedRef.current) return;
    initializedRef.current = true;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 13,
      zoomControl: true,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const mode = mapModeRef.current;
      if (mode !== 'view') {
        onMapClickRef.current({ lng: e.latlng.lng, lat: e.latlng.lat, alt: 0 });
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      initializedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = mapMode === 'view' ? '' : 'crosshair';
  }, [mapMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (startMarkerRef.current) { map.removeLayer(startMarkerRef.current); startMarkerRef.current = null; }
    if (startPoint) {
      const marker = L.marker([startPoint.lat, startPoint.lng], {
        icon: L.divIcon({
          className: '',
          html: '<div style="background:#52c41a;width:20px;height:20px;border-radius:50%;border:3px solid #fff;box-shadow:0 3px 8px rgba(82,196,26,0.6);font-size:10px;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;">S</div>',
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        }),
      }).addTo(map);
      marker.bindTooltip('起点', { permanent: true, direction: 'top', offset: [0, -12] });
      startMarkerRef.current = marker;
    }

    if (endMarkerRef.current) { map.removeLayer(endMarkerRef.current); endMarkerRef.current = null; }
    if (endPoint) {
      const marker = L.marker([endPoint.lat, endPoint.lng], {
        icon: L.divIcon({
          className: '',
          html: '<div style="background:#f5222d;width:20px;height:20px;border-radius:50%;border:3px solid #fff;box-shadow:0 3px 8px rgba(245,34,45,0.6);font-size:10px;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;">E</div>',
          iconSize: [20, 20],
          iconAnchor: [10, 10],
        }),
      }).addTo(map);
      marker.bindTooltip('终点', { permanent: true, direction: 'top', offset: [0, -12] });
      endMarkerRef.current = marker;
    }
  }, [startPoint, endPoint]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getPane('markerPane')) return;

    droneMarkersRef.current.forEach((marker) => { try { map.removeLayer(marker); } catch {} });
    droneMarkersRef.current.clear();

    drones.forEach((drone) => {
      try {
        const tel = telemetryMap.get(drone.id);
        const pos = tel ? tel.position : drone.currentPosition;
        if (!pos || pos.lat == null || pos.lng == null) return;
        const isInflight = drone.status === 'in-flight';

        const icon = L.divIcon({
          className: '',
          html: `<div style="
            width:${isInflight ? '28px' : '22px'};
            height:${isInflight ? '28px' : '22px'};
            background:${isInflight ? '#1890ff' : '#52c41a'};
            border:2px solid #fff;
            border-radius:50%;
            box-shadow:0 2px 6px rgba(0,0,0,0.4);
            display:flex;align-items:center;justify-content:center;
            font-size:9px;color:#fff;font-weight:700;
          ">🚁</div>`,
          iconSize: [isInflight ? 28 : 22, isInflight ? 28 : 22],
          iconAnchor: [isInflight ? 14 : 11, isInflight ? 14 : 11],
        });

        const marker = L.marker([pos.lat, pos.lng], { icon })
          .addTo(map)
          .bindTooltip(`${drone.name} | ${tel ? tel.velocity + ' km/h' : drone.status}`, {
            permanent: false, direction: 'top',
          });

        marker.on('click', () => onDroneClickRef.current(drone.id));
        droneMarkersRef.current.set(drone.id, marker);
      } catch {}
    });
  }, [drones, telemetryMap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    flightLinesRef.current.forEach((lines) => {
      map.removeLayer(lines.flown);
      map.removeLayer(lines.remaining);
    });
    flightLinesRef.current.clear();

    missionsTelemetry.forEach((tel, missionId) => {
      try {
        const mission = missions.find(m => m.id === missionId);
        if (!mission || !mission.origin || !mission.destination || !tel.position) return;
        const origin = mission.origin;
        const dest = mission.destination;
        const current = tel.position;
        if (origin.lat == null || origin.lng == null || current.lat == null || current.lng == null || dest.lat == null || dest.lng == null) return;

        const flownLine = L.polyline(
          [[origin.lat, origin.lng], [current.lat, current.lng]],
          { color: '#1677ff', weight: 4, opacity: 0.9 }
        ).addTo(map);

        const remainingLine = L.polyline(
          [[current.lat, current.lng], [dest.lat, dest.lng]],
          { color: '#fa8c16', weight: 3, dashArray: '8, 6', opacity: 0.85 }
        ).addTo(map);

        flightLinesRef.current.set(missionId, { flown: flownLine, remaining: remainingLine });
      } catch {}
    });
  }, [missionsTelemetry, missions]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const markers = droneMarkersRef.current;
    telemetryMap.forEach((tel, droneId) => {
      const marker = markers.get(droneId);
      if (marker) {
        try {
          marker.setLatLng([tel.position.lat, tel.position.lng]);
          marker.setTooltipContent(`${droneId} | ${tel.velocity} km/h | ${tel.power.batteryRemaining}%`);
        } catch {}
      }
    });
  }, [telemetryMap]);

  return <div ref={mapContainerRef} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />;
}
