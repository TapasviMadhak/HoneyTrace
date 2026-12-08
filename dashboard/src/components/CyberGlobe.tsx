import React, { useEffect, useMemo, useRef, useState } from 'react';
import Globe, { GlobeMethods } from 'react-globe.gl';
import { CanvasTexture, MeshBasicMaterial, SRGBColorSpace } from 'three';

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
}

const DEFAULT_TARGET: [number, number] = [19.0760, 72.8777]; // Mumbai, India

// Palette (keep in sync with tailwind.config.js)
const HOT = '#ff3d8b';
const SIGNAL = '#b4f72a';
const BRAND = '#c4b5fd';

const escapeHtml = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

type Ring = [number, number][];
type LandGeo = { features: { geometry: { type: string; coordinates: any } }[] };

/**
 * Paints the Earth as a field of dots (equirectangular canvas) instead of a
 * satellite photo: land is sampled on a lat/lng-corrected grid so dots look
 * evenly spaced on the sphere. No external image, no network round-trip.
 */
function buildEarthTexture(land: LandGeo | null): HTMLCanvasElement {
  const W = 2048;
  const H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Deep violet ocean with a faint graticule.
  const sea = ctx.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, '#120d2b');
  sea.addColorStop(0.5, '#171136');
  sea.addColorStop(1, '#0e0a24');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(167,139,250,0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let lng = -180; lng <= 180; lng += 30) {
    const x = ((lng + 180) / 360) * W;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * H;
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();

  if (!land) return canvas;

  // Rasterise land into a mask so we can sample "is this point land?".
  const mask = document.createElement('canvas');
  mask.width = W / 2;
  mask.height = H / 2;
  const m = mask.getContext('2d', { willReadFrequently: true })!;
  m.fillStyle = '#fff';
  const px = (lng: number, lat: number): [number, number] => [((lng + 180) / 360) * mask.width, ((90 - lat) / 180) * mask.height];
  const drawPoly = (rings: Ring[]) => {
    m.beginPath();
    for (const ring of rings) {
      ring.forEach(([lng, lat], i) => {
        const [x, y] = px(lng, lat);
        if (i === 0) m.moveTo(x, y);
        else m.lineTo(x, y);
      });
      m.closePath();
    }
    m.fill('evenodd');
  };
  for (const f of land.features) {
    const g = f.geometry;
    if (g.type === 'Polygon') drawPoly(g.coordinates);
    else if (g.type === 'MultiPolygon') g.coordinates.forEach(drawPoly);
  }
  const data = m.getImageData(0, 0, mask.width, mask.height).data;
  const isLand = (lng: number, lat: number) => {
    const [x, y] = px(lng, lat);
    const xi = Math.min(mask.width - 1, Math.max(0, Math.floor(x)));
    const yi = Math.min(mask.height - 1, Math.max(0, Math.floor(y)));
    return data[(yi * mask.width + xi) * 4 + 3] > 100;
  };

  const step = 1.5; // degrees between dots
  for (let lat = -84; lat <= 84; lat += step) {
    const cos = Math.cos((lat * Math.PI) / 180);
    const lngStep = step / Math.max(cos, 0.2);
    for (let lng = -180; lng < 180; lng += lngStep) {
      if (!isLand(lng, lat)) continue;
      const x = ((lng + 180) / 360) * W;
      const y = ((90 - lat) / 180) * H;
      // Compensate the equirectangular stretch so dots stay round on the sphere.
      const rx = 1.7 / Math.max(cos, 0.3);
      ctx.fillStyle = (Math.floor(lat / step) + Math.floor(lng / lngStep)) % 7 === 0 ? 'rgba(240,171,252,0.95)' : 'rgba(196,181,253,0.78)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, 1.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return canvas;
}

export const CyberGlobe: React.FC<CyberGlobeProps> = ({
  markers,
  liveArcs,
  targetCoords = DEFAULT_TARGET,
  selectedIP = null,
  selectedIPCoords = null,
  onSelectMarker,
}) => {
  const globeRef = useRef<GlobeMethods | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const hasInitializedCameraRef = useRef(false);
  const resumeTimer = useRef<number | undefined>(undefined);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const [earth, setEarth] = useState<HTMLCanvasElement>(() => buildEarthTexture(null));
  // Unlit material: the dotted texture shows at full strength, no shading needed.
  const material = useMemo(() => new MeshBasicMaterial({ color: 0xffffff }), []);
  const [ready, setReady] = useState(false);

  // Paint the dotted Earth once the land outline has loaded.
  useEffect(() => {
    let cancelled = false;
    fetch('/land.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((geo) => {
        if (!cancelled && geo) setEarth(buildEarthTexture(geo as LandGeo));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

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

  useEffect(() => {
    const tex = new CanvasTexture(earth);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 8;
    material.map?.dispose();
    material.map = tex;
    material.needsUpdate = true;
  }, [earth, material]);

  const onGlobeReady = () => {
    globeRef.current?.renderer().setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
  useEffect(() => {
    const controls = globeRef.current?.controls() as any;
    if (selectedIPCoords && globeRef.current && (selectedIPCoords.lat !== 0 || selectedIPCoords.lng !== 0)) {
      if (controls) controls.autoRotate = false;
      globeRef.current.pointOfView({ lat: selectedIPCoords.lat, lng: selectedIPCoords.lng, altitude: 1.7 }, 1200);
    } else if (controls && hasInitializedCameraRef.current) {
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
        altitude: selectedIP ? 0.4 : Math.min(0.7, Math.max(0.12, ratio * 0.6)),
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
          color: [BRAND, SIGNAL],
          city: selectedIPCoords.city,
          country: selectedIPCoords.country,
          ip: selectedIPCoords.ip,
        },
      ];
    }
    if (liveArcs && liveArcs.length > 0) {
      return liveArcs.map((a) => ({ ...a, color: [HOT, SIGNAL] }));
    }
    return activeAttackMarkers.slice(0, 20).map((m) => ({
      startLat: m.lat,
      startLng: m.lng,
      endLat: targetCoords[0],
      endLng: targetCoords[1],
      color: [HOT, SIGNAL],
      city: m.city,
      country: m.country,
    }));
  }, [liveArcs, activeAttackMarkers, targetCoords, selectedIPCoords]);

  // Ripples: a steady lime pulse at the sensor, plus a pink ripple where each fresh attack began.
  const ringsData = useMemo(() => {
    const sensor = { lat: targetCoords[0], lng: targetCoords[1], maxR: 5.5, speed: 2.4, period: 1100, rgb: '180,247,42' };
    if (selectedIPCoords) return [sensor, { lat: selectedIPCoords.lat, lng: selectedIPCoords.lng, maxR: 4, speed: 2, period: 1200, rgb: '196,181,253' }];
    const origins = (liveArcs || []).slice(0, 5).map((a) => ({ lat: a.startLat, lng: a.startLng, maxR: 4, speed: 2.2, period: 1800, rgb: '255,61,139' }));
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
        atmosphereColor="#9b6dff"
        atmosphereAltitude={0.22}
        // Attack trajectories
        arcsData={arcsData}
        arcColor={(d: any) => d.color || [HOT, SIGNAL]}
        arcAltitudeAutoScale={0.42}
        arcStroke={selectedIP ? 1.1 : 0.55}
        arcDashLength={0.38}
        arcDashGap={0.22}
        arcDashAnimateTime={1900}
        arcDashInitialGap={(d: any) => (d.startLat ? Math.abs(d.startLat) % 1 : 0)}
        // Pillars
        pointsData={pointsData}
        pointColor={(d: any) => d.color}
        pointAltitude={(d: any) => d.altitude}
        pointRadius={(d: any) => d.radius}
        pointResolution={20}
        pointLabel={(d: any) => {
          const sensor = d.color === SIGNAL;
          const accent = sensor ? SIGNAL : d.color === BRAND ? BRAND : HOT;
          return `
          <div style="background: rgba(11,10,22,0.92); border: 1px solid ${accent}66; border-radius: 12px; padding: 9px 12px; font-family: 'Inter Variable', system-ui, sans-serif; font-size: 11px; color: #fff; box-shadow: 0 10px 40px -8px ${accent}66; backdrop-filter: blur(10px);">
            <div style="font-family: 'Space Grotesk Variable', system-ui, sans-serif; font-weight: 600; font-size: 13px; margin-bottom: 3px;">
              ${escapeHtml(d.city)}, ${escapeHtml(d.country)}
            </div>
            ${d.ip && !sensor ? `<div style="font-family: monospace; color: #bebcd6; margin-bottom: 3px;">${escapeHtml(d.ip)}</div>` : ''}
            ${sensor ? `<div style="color: ${SIGNAL}; font-weight: 600;">Our decoy server lives here</div>` : `<div style="color: ${accent}; font-weight: 600;">${Number(d.count).toLocaleString()} attacks from here</div>`}
          </div>`;
        }}
        onPointClick={(pt: any) => onSelectMarker && onSelectMarker(pt)}
        // Ripples
        ringsData={ringsData}
        ringColor={(d: any) => (t: number) => `rgba(${d.rgb},${Math.max(0, 1 - t)})`}
        ringMaxRadius={(d: any) => d.maxR}
        ringPropagationSpeed={(d: any) => d.speed}
        ringRepeatPeriod={(d: any) => d.period}
        // Sensor label
        labelsData={labelsData}
        labelText={(d: any) => d.text}
        labelSize={0.9}
        labelDotRadius={0}
        labelColor={() => SIGNAL}
        labelAltitude={0.23}
        labelResolution={2}
      />
    </div>
  );
};

export default CyberGlobe;
