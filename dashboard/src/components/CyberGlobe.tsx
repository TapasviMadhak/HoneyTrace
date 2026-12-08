import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Globe, { GlobeMethods } from 'react-globe.gl';
import { MeshPhongMaterial } from 'three';

export interface ThreatMarker {
  lat: number;
  lng: number;
  size: number;
  count: number;
  city?: string;
  country?: string;
  ip?: string;
}

export interface AttackArc {
  startLat: number;
  startLng: number;
  endLat: number;
  endLng: number;
  color?: string[];
  city?: string;
  country?: string;
  ip?: string;
}

interface CyberGlobeProps {
  markers: ThreatMarker[];
  liveArcs: AttackArc[];
  targetCoords?: [number, number]; // [lat, lon], default Mumbai [19.0760, 72.8777]
  selectedIP?: string | null;
  selectedIPCoords?: { lat: number; lng: number; city?: string; country?: string; ip?: string } | null;
  onSelectMarker?: (marker: ThreatMarker) => void;
  /** Attack counts keyed by ISO alpha-2 country code; lights countries up. */
  countryCounts?: Record<string, number>;
}

const DEFAULT_TARGET: [number, number] = [19.0760, 72.8777]; // Mumbai, India

// Palette (keep in sync with tailwind.config.js)
const HOT = '#ff5d3d';
const SIGNAL = '#39e879';
const BRAND = '#b5ccfd';

const escapeHtml = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

type CountryFeature = { properties: { a2: string; name: string }; geometry: unknown };

const hexToRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number, alpha = 1) => {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
};

const LAND = '#1a2440'; // quiet countries
const ARC = '#8fb0ff'; // attack lines: one calm colour, no gradient

/**
 * Keep the previous reference while the content is unchanged. The stats poll
 * every 5 s hands us brand-new arrays with the same data; without this the
 * globe rebuilt every arc, pillar and country each time (the visible "restart").
 */
function useStable<T>(value: T): T {
  const key = JSON.stringify(value);
  const ref = useRef({ key, value });
  if (ref.current.key !== key) ref.current = { key, value };
  return ref.current.value;
}

// Accessors that never change identity, so the globe never re-runs them needlessly.
const polygonGeometry = (d: any) => d.geometry;
const polygonStroke = () => 'rgba(139,174,250,0.28)';
const arcColorOf = (d: any) => (d.selected ? SIGNAL : ARC);
const arcInitialGap = (d: any) => (d.startLat ? Math.abs(d.startLat) % 1 : 0);
const pointColorOf = (d: any) => d.color;
const pointAltitudeOf = (d: any) => d.altitude;
const pointRadiusOf = (d: any) => d.radius * 0.7;
const ringColorOf = (d: any) => (t: number) => `rgba(${d.rgb},${Math.max(0, 1 - t)})`;
const ringMaxROf = (d: any) => d.maxR;
const ringSpeedOf = (d: any) => d.speed;
const ringPeriodOf = (d: any) => d.period;
const labelTextOf = (d: any) => d.text;
const labelColorOf = () => SIGNAL;
const pointLabelOf = (d: any) => {
  const sensor = d.color === SIGNAL;
  const accent = sensor ? SIGNAL : d.color === BRAND ? BRAND : HOT;
  return `
  <div style="background: rgba(8,11,20,0.92); border: 1px solid ${accent}66; border-radius: 12px; padding: 9px 12px; font-family: 'Inter Variable', system-ui, sans-serif; font-size: 11px; color: #fff; backdrop-filter: blur(10px);">
    <div style="font-family: 'Space Grotesk Variable', system-ui, sans-serif; font-weight: 600; font-size: 13px; margin-bottom: 3px;">
      ${escapeHtml(d.city)}, ${escapeHtml(d.country)}
    </div>
    ${d.ip && !sensor ? `<div style="font-family: monospace; color: #bcc3d4; margin-bottom: 3px;">${escapeHtml(d.ip)}</div>` : ''}
    ${sensor ? `<div style="color: ${SIGNAL}; font-weight: 600;">Our decoy server lives here</div>` : `<div style="color: ${accent}; font-weight: 600;">${Number(d.count).toLocaleString()} attacks from here</div>`}
  </div>`;
};
const LAND_HOT_FROM = '#33304f'; // first heat step
const LAND_HOT_TO = '#e4532f'; // hottest country (a touch deeper than HOT)

const CyberGlobeInner: React.FC<CyberGlobeProps> = ({
  markers: markersIn,
  liveArcs: liveArcsIn,
  targetCoords: targetIn = DEFAULT_TARGET,
  selectedIP = null,
  selectedIPCoords: selectedIn = null,
  onSelectMarker,
  countryCounts: countsIn,
}) => {
  const markers = useStable(markersIn);
  const liveArcs = useStable(liveArcsIn);
  const targetCoords = useStable(targetIn);
  const selectedIPCoords = useStable(selectedIn);
  const countryCounts = useStable(countsIn || {});
  const onSelectRef = useRef(onSelectMarker);
  onSelectRef.current = onSelectMarker;
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const hasInitializedCameraRef = useRef(false);
  const resumeTimer = useRef<number | undefined>(undefined);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [countries, setCountries] = useState<CountryFeature[]>([]);
  const [hovered, setHovered] = useState<CountryFeature | null>(null);
  const [ready, setReady] = useState(false);
  // Deep, slightly glossy ocean; land is drawn as real country shapes on top.
  const material = useMemo(
    () => new MeshPhongMaterial({ color: 0x0a1226, emissive: 0x050913, shininess: 14, specular: 0x1d3a7a }),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    fetch('/countries.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((geo) => {
        if (!cancelled && geo?.features) setCountries(geo.features as CountryFeature[]);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const maxCountry = useMemo(() => Math.max(1, ...Object.values(countryCounts)), [countryCounts]);
  // Quantised so small count changes between polls don't rebuild country shapes.
  const heat = useCallback(
    (f: CountryFeature) => {
      const n = countryCounts[f.properties.a2] || 0;
      return n > 0 ? Math.max(0.1, Math.round((n / maxCountry) * 20) / 20) : 0;
    },
    [countryCounts, maxCountry],
  );
  const polygonCap = useCallback(
    (d: any) => {
      const h = heat(d);
      if (d === hovered) return h > 0 ? mix(LAND_HOT_FROM, HOT, Math.min(1, h + 0.3)) : '#2a3a62';
      return h > 0 ? mix(LAND_HOT_FROM, LAND_HOT_TO, Math.pow(h, 1.4), 0.6 + 0.3 * h) : LAND;
    },
    [heat, hovered],
  );
  const polygonSide = useCallback((d: any) => (heat(d) > 0 ? 'rgba(228,83,47,0.18)' : 'rgba(26,36,64,0.6)'), [heat]);
  const polygonAlt = useCallback((d: any) => 0.006 + heat(d) * 0.022, [heat]);
  const polygonLabelOf = useCallback(
    (d: any) => {
      const n = countryCounts[d.properties.a2] || 0;
      return `<div style="background: rgba(8,11,20,0.92); border: 1px solid ${n ? HOT : '#5c8df6'}55; border-radius: 12px; padding: 8px 12px; font-family: 'Inter Variable', system-ui, sans-serif; font-size: 11px; color: #fff; backdrop-filter: blur(10px);">
            <div style="font-family: 'Space Grotesk Variable', system-ui, sans-serif; font-weight: 600; font-size: 13px;">${escapeHtml(d.properties.name)}</div>
            <div style="color: ${n ? HOT : '#9aa3b5'}; margin-top: 2px;">${n ? `${n.toLocaleString()} attacks` : 'No attacks recorded'}</div>
          </div>`;
    },
    [countryCounts],
  );
  const onHover = useCallback((d: any) => setHovered(d || null), []);
  const onPointClick = useCallback((pt: any) => onSelectRef.current?.(pt), []);

  // Dynamically track container dimensions
  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        const { clientWidth, clientHeight } = containerRef.current;
        setDimensions({
          width: clientWidth || window.innerWidth,
          height: clientHeight || window.innerHeight,
        });
      }
    };

    updateDimensions();
    const resizeObserver = new ResizeObserver(updateDimensions);
    if (containerRef.current) resizeObserver.observe(containerRef.current);
    return () => resizeObserver.disconnect();
  }, []);

  const onGlobeReady = () => {
    globeRef.current?.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.5 : 1.75));
    setReady(true);
  };

  // Configure initial camera ONCE; slow auto-rotation that yields to the user.
  useEffect(() => {
    if (!globeRef.current || hasInitializedCameraRef.current) return;
    hasInitializedCameraRef.current = true;
    globeRef.current.pointOfView({ lat: targetCoords[0] + 8, lng: targetCoords[1] - 8, altitude: 2.05 }, 1400);

    const controls = globeRef.current.controls() as any;
    if (controls) {
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.45;
      controls.enableDamping = true;
      controls.dampingFactor = 0.06;
      controls.minDistance = 140;
      controls.maxDistance = 650;
      controls.addEventListener('start', () => {
        controls.autoRotate = false;
        window.clearTimeout(resumeTimer.current);
      });
      controls.addEventListener('end', () => {
        window.clearTimeout(resumeTimer.current);
        resumeTimer.current = window.setTimeout(() => {
          controls.autoRotate = true;
        }, 6000);
      });
    }
    return () => window.clearTimeout(resumeTimer.current);
  }, [targetCoords, ready]);

  // Stop spinning while tracking one attacker; fly the camera to it.
  const wasTracking = useRef(false);
  useEffect(() => {
    const controls = globeRef.current?.controls() as any;
    if (selectedIPCoords && globeRef.current && (selectedIPCoords.lat !== 0 || selectedIPCoords.lng !== 0)) {
      wasTracking.current = true;
      if (controls) controls.autoRotate = false;
      globeRef.current.pointOfView({ lat: selectedIPCoords.lat, lng: selectedIPCoords.lng, altitude: 1.7 }, 1200);
    } else if (controls && wasTracking.current) {
      wasTracking.current = false;
      controls.autoRotate = true;
    }
  }, [selectedIPCoords]);

  // Top origin clusters only, to keep the globe legible.
  const activeAttackMarkers = useMemo(() => {
    const valid = markers.filter(
      (m) => (m.lat !== 0 || m.lng !== 0) && m.count > 0 && m.country && m.country !== 'Unknown' && m.country !== 'XX',
    );
    return valid.sort((a, b) => (b.count || 0) - (a.count || 0)).slice(0, 15);
  }, [markers]);

  const maxHits = useMemo(() => Math.max(1, ...activeAttackMarkers.map((m) => m.count || 1)), [activeAttackMarkers]);

  // Pillars: attackers in hot pink, the sensor in acid lime.
  const pointsData = useMemo(() => {
    let source = activeAttackMarkers;
    if (selectedIPCoords && (selectedIPCoords.lat !== 0 || selectedIPCoords.lng !== 0)) {
      source = [
        {
          lat: selectedIPCoords.lat,
          lng: selectedIPCoords.lng,
          count: 100,
          size: 0.1,
          city: selectedIPCoords.city || 'Attacker',
          country: selectedIPCoords.country || 'Origin',
          ip: selectedIPCoords.ip || selectedIP || 'Selected IP',
        },
      ];
    }
    const pts = source.map((m) => {
      const ratio = (m.count || 1) / maxHits;
      return {
        ...m,
        altitude: selectedIP ? 0.4 : Math.min(0.5, Math.max(0.08, ratio * 0.45)),
        radius: selectedIP ? 0.5 : Math.min(0.5, Math.max(0.24, 0.24 + ratio * 0.3)),
        color: selectedIP ? BRAND : HOT,
        city: m.city || 'Unknown',
        country: m.country || 'Unknown',
      };
    });
    pts.push({
      lat: targetCoords[0],
      lng: targetCoords[1],
      altitude: 0.2,
      radius: 0.5,
      count: 99999,
      size: 0.5,
      city: 'Mumbai (Sensor)',
      country: 'India',
      color: SIGNAL,
      ip: 'Sensor-Node-01',
    });
    return pts;
  }, [activeAttackMarkers, targetCoords, maxHits, selectedIP, selectedIPCoords]);

  // Trajectories: attacker (hot) → sensor (lime).
  const arcsData = useMemo(() => {
    if (selectedIPCoords && (selectedIPCoords.lat !== 0 || selectedIPCoords.lng !== 0)) {
      return [
        {
          startLat: selectedIPCoords.lat,
          startLng: selectedIPCoords.lng,
          endLat: targetCoords[0],
          endLng: targetCoords[1],
          selected: true,
          city: selectedIPCoords.city,
          country: selectedIPCoords.country,
          ip: selectedIPCoords.ip,
        },
      ];
    }
    if (liveArcs && liveArcs.length > 0) {
      return liveArcs;
    }
    return activeAttackMarkers.slice(0, 20).map((m) => ({
      startLat: m.lat,
      startLng: m.lng,
      endLat: targetCoords[0],
      endLng: targetCoords[1],
      city: m.city,
      country: m.country,
    }));
  }, [liveArcs, activeAttackMarkers, targetCoords, selectedIPCoords]);

  // Ripples: a steady lime pulse at the sensor, plus a pink ripple where each fresh attack began.
  const ringsData = useMemo(() => {
    const sensor = { lat: targetCoords[0], lng: targetCoords[1], maxR: 5.5, speed: 2.4, period: 1100, rgb: '180,247,42' };
    if (selectedIPCoords) return [sensor, { lat: selectedIPCoords.lat, lng: selectedIPCoords.lng, maxR: 4, speed: 2, period: 1200, rgb: '196,181,253' }];
    const origins = (liveArcs || []).slice(0, 5).map((a) => ({ lat: a.startLat, lng: a.startLng, maxR: 4, speed: 2.2, period: 1800, rgb: '255,93,61' }));
    return [sensor, ...origins];
  }, [targetCoords, liveArcs, selectedIPCoords]);

  const labelsData = useMemo(
    () => [{ lat: targetCoords[0], lng: targetCoords[1], text: 'SENSOR' }],
    [targetCoords],
  );

  return (
    <div ref={containerRef} className="relative h-full min-h-[320px] w-full select-none overflow-hidden">
      <Globe
        ref={globeRef}
        width={dimensions.width}
        height={dimensions.height}
        backgroundColor="rgba(0,0,0,0)"
        rendererConfig={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        globeMaterial={material}
        onGlobeReady={onGlobeReady}
        showAtmosphere={true}
        atmosphereColor="#6d9bff"
        atmosphereAltitude={0.22}
        // Countries, lit by how much they attack us
        polygonsData={countries}
        polygonGeoJsonGeometry={polygonGeometry}
        polygonCapColor={polygonCap}
        polygonSideColor={polygonSide}
        polygonStrokeColor={polygonStroke}
        polygonAltitude={polygonAlt}
        polygonsTransitionDuration={0}
        onPolygonHover={onHover}
        polygonLabel={polygonLabelOf}
        // Attack trajectories
        arcsData={arcsData}
        arcColor={arcColorOf}
        arcAltitudeAutoScale={0.42}
        arcStroke={selectedIP ? 1 : 0.5}
        arcDashLength={0.4}
        arcDashGap={0.6}
        arcDashAnimateTime={4200}
        arcDashInitialGap={arcInitialGap}
        // Pillars
        pointsData={pointsData}
        pointColor={pointColorOf}
        pointAltitude={pointAltitudeOf}
        pointRadius={pointRadiusOf}
        pointsTransitionDuration={0}
        pointResolution={20}
        pointLabel={pointLabelOf}
        onPointClick={onPointClick}
        // Ripples
        ringsData={ringsData}
        ringColor={ringColorOf}
        ringMaxRadius={ringMaxROf}
        ringPropagationSpeed={ringSpeedOf}
        ringRepeatPeriod={ringPeriodOf}
        // Sensor label
        labelsData={labelsData}
        labelText={labelTextOf}
        labelSize={0.9}
        labelDotRadius={0}
        labelColor={labelColorOf}
        labelAltitude={0.23}
        labelResolution={2}
      />
    </div>
  );
};

export const CyberGlobe = memo(CyberGlobeInner);
export default CyberGlobe;
