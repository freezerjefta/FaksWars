import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crown,
  LocateFixed,
  MapPin,
  Minus,
  Move,
  Plus,
  Shield,
  Swords,
  Users,
} from 'lucide-react';
import {
  formatClanSubtitle,
  NOVI_SAD_FACULTIES,
} from '../../shared/noviSadData';
import type {
  ClanDoc,
  FacultyFirestoreState,
  FacultyInfo,
  UserProfilePublic,
} from '../../shared/types';
import { ClanCrestSvg } from './ClanCrestSvg';

interface Props {
  clans: ClanDoc[];
  facultyStates: FacultyFirestoreState[];
  selectedFacultyId: string;
  onSelectFaculty: (facultyId: string) => void;
  userProfile: UserProfilePublic | null;
  onChallengeClan: (defenderClan: ClanDoc) => void;
  onInspectClan: (clan: ClanDoc) => void;
}

const MAP_WIDTH = 1200;
const MAP_HEIGHT = 800;

export function NoviSadMap({
  clans,
  facultyStates,
  selectedFacultyId,
  onSelectFaculty,
  userProfile,
  onChallengeClan,
  onInspectClan,
}: Props) {
  const selectedFaculty: FacultyInfo =
    NOVI_SAD_FACULTIES.find((f) => f.id === selectedFacultyId) || NOVI_SAD_FACULTIES[0];

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 760, height: 520 });
  const [zoom, setZoom] = useState(0.78);
  const zoomRef = useRef(0.78);
  const [pan, setPan] = useState({ x: -70, y: -40 });
  const [isDragging, setIsDragging] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    originPanX: 0,
    originPanY: 0,
    moved: false,
  });
  const initializedRef = useRef(false);

  const getMinZoom = useCallback((vw: number, vh: number) => {
    const coverZoom = Math.max(vw / MAP_WIDTH, vh / MAP_HEIGHT);
    return Math.max(0.48, Math.min(0.85, coverZoom));
  }, []);

  const clampPan = useCallback(
    (nextX: number, nextY: number, currentZoom: number, vw: number, vh: number) => {
      const scaledW = MAP_WIDTH * currentZoom;
      const scaledH = MAP_HEIGHT * currentZoom;

      const minX = scaledW > vw ? vw - scaledW : (vw - scaledW) / 2;
      const maxX = scaledW > vw ? 0 : (vw - scaledW) / 2;
      const minY = scaledH > vh ? vh - scaledH : (vh - scaledH) / 2;
      const maxY = scaledH > vh ? 0 : (vh - scaledH) / 2;

      return {
        x: Math.min(maxX, Math.max(minX, nextX)),
        y: Math.min(maxY, Math.max(minY, nextY)),
      };
    },
    [],
  );

  const centerOnPoint = useCallback(
    (mapX: number, mapY: number, targetZoom: number, vw: number, vh: number) => {
      const rawX = vw / 2 - mapX * targetZoom;
      const rawY = vh / 2 - mapY * targetZoom;
      return clampPan(rawX, rawY, targetZoom, vw, vh);
    },
    [clampPan],
  );

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      setViewportSize({ width: rect.width, height: rect.height });

      if (!initializedRef.current) {
        initializedRef.current = true;
        const defaultZoom = rect.width < 640 ? 0.78 : Math.max(0.74, rect.width / MAP_WIDTH);
        zoomRef.current = defaultZoom;
        setZoom(defaultZoom);
        setPan(centerOnPoint(595, 435, defaultZoom, rect.width, rect.height));
      } else {
        setPan((prev) => clampPan(prev.x, prev.y, zoomRef.current, rect.width, rect.height));
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [centerOnPoint, clampPan]);

  const applyZoom = (delta: number) => {
    const minZ = getMinZoom(viewportSize.width, viewportSize.height);
    const nextZoom = Math.min(1.65, Math.max(minZ, Number((zoom + delta).toFixed(2))));
    if (nextZoom === zoom) return;

    const centerMapX = (viewportSize.width / 2 - pan.x) / zoom;
    const centerMapY = (viewportSize.height / 2 - pan.y) / zoom;
    const nextPan = centerOnPoint(
      centerMapX,
      centerMapY,
      nextZoom,
      viewportSize.width,
      viewportSize.height,
    );
    zoomRef.current = nextZoom;
    setZoom(nextZoom);
    setPan(nextPan);
  };

  const resetView = () => {
    const defaultZoom =
      viewportSize.width < 640
        ? 0.78
        : Math.max(0.74, viewportSize.width / MAP_WIDTH);
    zoomRef.current = defaultZoom;
    setZoom(defaultZoom);
    setPan(
      centerOnPoint(
        selectedFaculty.mapX,
        selectedFaculty.mapY,
        defaultZoom,
        viewportSize.width,
        viewportSize.height,
      ),
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originPanX: pan.x,
      originPanY: pan.y,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragStateRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      d.moved = true;
    }
    setPan(
      clampPan(
        d.originPanX + dx,
        d.originPanY + dy,
        zoom,
        viewportSize.width,
        viewportSize.height,
      ),
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current.pointerId === e.pointerId) {
      dragStateRef.current.active = false;
      dragStateRef.current.pointerId = null;
      setIsDragging(false);
    }
  };

  const getTopClanForFaculty = (facultyId: string): ClanDoc | undefined => {
    const list = clans
      .filter((c) => c.facultyId === facultyId)
      .sort((a, b) => b.points - a.points);
    return list[0];
  };

  const getFacultyState = (facultyId: string): FacultyFirestoreState | undefined =>
    facultyStates.find((f) => f.id === facultyId);

  const hasFacultyCrown = (facultyId: string): boolean => {
    const st = getFacultyState(facultyId);
    if (!st?.currentCrownUntil) return false;
    return new Date(st.currentCrownUntil).getTime() > Date.now();
  };

  const facultyClans = clans
    .filter((c) => c.facultyId === selectedFaculty.id)
    .sort((a, b) => b.points - a.points);

  const selectedFacultyState = getFacultyState(selectedFaculty.id);
  const selectedFacultyCrowned = hasFacultyCrown(selectedFaculty.id);
  const isUserFaculty = userProfile?.facultyId === selectedFaculty.id;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left: Interactive Novi Sad Cartographic Parchment Map */}
      <div className="lg:col-span-8 bg-[#F5ECD9] border border-[#B99C72] rounded-2xl overflow-hidden flex flex-col shadow-[0_6px_22px_rgba(42,29,18,0.1)]">
        <div className="relative min-h-[136px] sm:min-h-[152px] overflow-hidden border-b border-[#B99C72] flex items-end">
          <img
            src="/assets/parchment-map-bg.png"
            alt=""
            aria-hidden="true"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-55 sepia-[0.15]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#F5ECD9] via-[#EFE0C4]/75 to-[#DFCAA4]/30" />
          <div className="relative z-10 w-full px-4 py-4 sm:px-5 sm:py-4 flex flex-wrap items-end justify-between gap-2.5">
            <div>
              <p className="text-xs text-[#9E2A2B] font-semibold">
                Univerzitet u Novom Sadu · 45.2461° N, 19.8517° E
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#2A1D12] tracking-wide leading-tight mt-0.5">
                Teritorijalna Mapa Fakulteta
              </h1>
            </div>
            <div className="text-xs text-[#4F3B27] font-mono-nums font-semibold bg-[#F5ECD9]/85 border border-[#C7AE88] px-2.5 py-1 rounded-lg">
              10 fakulteta · {clans.length} aktivnih klanova
            </div>
          </div>
        </div>

        {/* Interactive Pannable & Zoomable Parchment Viewport */}
        <div
          ref={viewportRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative flex-1 min-h-[460px] sm:min-h-[540px] bg-[#E3CFAF] overflow-hidden select-none touch-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {/* Floating Map Navigation Controls */}
          <div className="absolute top-3 right-3 z-40 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => applyZoom(0.2)}
              className="w-10 h-10 rounded-xl bg-[#F5ECD9]/95 border border-[#B99C72] text-[#2A1D12] hover:border-[#9E2A2B] hover:text-[#9E2A2B] shadow-sm flex items-center justify-center transition-colors"
              aria-label="Uvećaj mapu"
              title="Uvećaj mapu"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => applyZoom(-0.2)}
              className="w-10 h-10 rounded-xl bg-[#F5ECD9]/95 border border-[#B99C72] text-[#2A1D12] hover:border-[#9E2A2B] hover:text-[#9E2A2B] shadow-sm flex items-center justify-center transition-colors"
              aria-label="Umanji mapu"
              title="Umanji mapu"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              className="w-10 h-10 rounded-xl bg-[#F5ECD9]/95 border border-[#B99C72] text-[#2A1D12] hover:border-[#9E2A2B] hover:text-[#9E2A2B] shadow-sm flex items-center justify-center transition-colors"
              aria-label="Centriraj mapu"
              title="Centriraj na izabrani fakultet"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>

          <div className="absolute bottom-3 right-3 z-40 pointer-events-none px-2.5 py-1 rounded-lg bg-[#F5ECD9]/90 border border-[#C7AE88] text-[11px] font-medium text-[#5C442E] flex items-center gap-1.5 shadow-xs">
            <Move className="w-3 h-3 text-[#9E2A2B]" />
            <span>Prevlači mapu za pregled fakulteta</span>
          </div>

          {/* 1200x800 Pan & Zoom Canvas */}
          <div
            style={{
              width: `${MAP_WIDTH}px`,
              height: `${MAP_HEIGHT}px`,
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
            className="absolute top-0 left-0 will-change-transform"
          >
            <svg
              viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
              width={MAP_WIDTH}
              height={MAP_HEIGHT}
              className="block w-full h-full select-none"
              role="img"
              aria-label="Interaktivna kartografska mapa fakulteta u Novom Sadu"
            >
              <defs>
                {/* Cartographic Latitude/Longitude Grid */}
                <pattern id="ns-grid" width="80" height="80" patternUnits="userSpaceOnUse">
                  <path d="M 80 0 L 0 0 0 80" fill="none" stroke="#8C6D4B" strokeOpacity="0.18" strokeWidth="1" />
                </pattern>
                {/* Warm Aged Parchment Vignette */}
                <radialGradient id="parchment-bg" cx="50%" cy="48%" r="65%">
                  <stop offset="0%" stopColor="#F0E4CC" />
                  <stop offset="68%" stopColor="#E4D0AE" />
                  <stop offset="100%" stopColor="#C8AB7F" />
                </radialGradient>
                {/* Slate-Teal Danube River */}
                <linearGradient id="danube-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#48757A" />
                  <stop offset="55%" stopColor="#3B666C" />
                  <stop offset="100%" stopColor="#31565C" />
                </linearGradient>
                {/* Champion Crown Gold Aura */}
                <radialGradient id="crown-aura" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#D99B26" stopOpacity="0.52" />
                  <stop offset="100%" stopColor="#D99B26" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Parchment Base & Grid */}
              <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#parchment-bg)" />
              <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill="url(#ns-grid)" />

              {/* Subtle Topographic Contour Rings */}
              <g fill="none" stroke="#9B7E58" strokeOpacity="0.24" strokeWidth="1.3">
                <path d="M 110 150 Q 300 70 530 110 T 910 120 Q 1030 220 940 390 T 620 660 Q 300 700 140 530 Z" />
                <path d="M 200 220 Q 380 155 580 195 T 850 220 Q 920 340 815 495 T 520 620 Q 290 610 205 460 Z" />
                <path d="M 380 340 Q 600 295 820 380 T 800 635 Q 600 675 430 580 Z" />
                <path d="M 75 95 Q 190 45 330 85" />
                <path d="M 960 80 Q 1090 130 1145 260" />
              </g>

              {/* Cartographic Red Dotted Roads & Territorial Borders */}
              <g fill="none" stroke="#9E2A2B" strokeOpacity="0.65" strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round">
                <path d="M 175 345 Q 295 295 375 255 L 540 135" />
                <path d="M 375 255 Q 435 315 490 365 L 615 435" />
                <path d="M 490 365 L 435 505 L 525 615 L 695 605 L 785 485 L 745 335 L 615 435" />
                <path d="M 175 345 Q 280 480 435 505" />
              </g>

              {/* Hand-Inked Trees (Limanski Park, Dunavski Park & Campus Groves) */}
              <g stroke="#2A1D12" strokeWidth="1.35" fill="#B5A479">
                {[
                  [340, 615], [362, 628], [384, 614], [322, 632],
                  [615, 225], [636, 214], [654, 228], [672, 216],
                  [845, 285], [866, 298], [886, 284],
                  [255, 225], [276, 238], [295, 224],
                  [732, 632], [754, 620], [774, 634],
                ].map(([tx, ty], i) => (
                  <g key={`tree-${i}`} transform={`translate(${tx}, ${ty})`}>
                    <line x1="0" y1="6" x2="0" y2="13" stroke="#2A1D12" strokeWidth="1.5" />
                    <circle cx="0" cy="2" r="7" />
                    <circle cx="-4.5" cy="4.5" r="4.8" />
                    <circle cx="4.5" cy="4.5" r="4.8" />
                  </g>
                ))}
              </g>

              {/* Campus Zone Cartographic Dashed Boundary */}
              <ellipse
                cx="618"
                cy="488"
                rx="265"
                ry="195"
                fill="#D4BC93"
                fillOpacity="0.28"
                stroke="#6A4D32"
                strokeDasharray="7 5"
                strokeWidth="1.6"
              />

              {/* Zone Cartography Labels */}
              <text x="618" y="318" textAnchor="middle" fill="#4F3B27" fontSize="13" fontWeight="700" letterSpacing="1.6" fontFamily="Cinzel, serif">
                UNIVERZITETSKI KAMPUS
              </text>
              <text x="540" y="76" textAnchor="middle" fill="#684E35" fontSize="12" fontWeight="700" letterSpacing="1.3" fontFamily="Cinzel, serif">
                STARI GRAD
              </text>
              <text x="175" y="275" textAnchor="middle" fill="#684E35" fontSize="12" fontWeight="700" letterSpacing="1.2" fontFamily="Cinzel, serif">
                KLINIČKI CENTAR
              </text>

              {/* Danube River (Bačka bank -> Srem bank true dual-bank channel) */}
              <path
                d="M -10 688 C 240 676, 490 704, 710 668 C 860 642, 955 520, 1025 350 C 1065 250, 1105 140, 1145 -10 L 1215 -10 C 1175 180, 1138 295, 1095 405 C 1025 585, 925 718, 755 748 C 515 788, 260 760, -10 772 Z"
                fill="url(#danube-grad)"
                stroke="#2A1D12"
                strokeWidth="2.2"
              />
              {/* Hand-drawn River Ripple & Wave Flourishes */}
              <g fill="none" stroke="#D9E7E8" strokeOpacity="0.48" strokeWidth="1.6" strokeLinecap="round">
                <path d="M 190 725 Q 210 718 230 725 T 270 725" />
                <path d="M 505 730 Q 525 723 545 730 T 585 730" />
                <path d="M 982 500 Q 1002 493 1022 500" />
                <path d="M 1068 310 Q 1088 303 1108 310" />
              </g>
              {/* Outer Parchment Ink Wave Flourishes */}
              <g fill="none" stroke="#5A422B" strokeOpacity="0.45" strokeWidth="1.7" strokeLinecap="round">
                <path d="M 55 74 Q 67 63 79 74 Q 91 63 103 74" />
                <path d="M 1005 68 Q 1017 57 1029 68 Q 1041 57 1053 68" />
                <path d="M 68 488 Q 80 477 92 488 Q 104 477 116 488" />
              </g>
              <text x="836" y="672" textAnchor="middle" fill="#E8DFCE" fillOpacity="0.92" fontSize="14.5" fontWeight="700" letterSpacing="2.4" fontFamily="Cinzel, serif" transform="rotate(-28 836 672)">
                DUNAV
              </text>

              {/* Hand-Inked Stone Bridges Spanning Bank-to-Bank Across the Danube */}
              {[
                { x1: 356, y1: 678, x2: 376, y2: 782 },
                { x1: 888, y1: 553, x2: 972, y2: 643 },
                { x1: 1068, y1: 200, x2: 1161, y2: 255 },
              ].map((b, idx) => {
                const dx = b.x2 - b.x1;
                const dy = b.y2 - b.y1;
                const len = Math.hypot(dx, dy) || 1;
                const nx = (-dy / len) * 9;
                const ny = (dx / len) * 9;
                const deckPts = `${b.x1 + nx},${b.y1 + ny} ${b.x2 + nx},${b.y2 + ny} ${b.x2 - nx},${b.y2 - ny} ${b.x1 - nx},${b.y1 - ny}`;
                return (
                  <g key={`bridge-${idx}`}>
                    <polygon points={deckPts} fill="#C6AA7E" stroke="#2A1D12" strokeWidth="1.7" strokeLinejoin="round" />
                    <line
                      x1={b.x1 + nx * 0.65}
                      y1={b.y1 + ny * 0.65}
                      x2={b.x2 + nx * 0.65}
                      y2={b.y2 + ny * 0.65}
                      stroke="#5A422B"
                      strokeWidth="1.1"
                    />
                    <line
                      x1={b.x1 - nx * 0.65}
                      y1={b.y1 - ny * 0.65}
                      x2={b.x2 - nx * 0.65}
                      y2={b.y2 - ny * 0.65}
                      stroke="#5A422B"
                      strokeWidth="1.1"
                    />
                  </g>
                );
              })}

              {/* Petrovaradin Fortress Hand-Inked Citadel + Fruška Gora Foothills (Srem Bank) */}
              <g stroke="#2A1D12" strokeWidth="1.8" fill="#A98B65" strokeLinejoin="round">
                <path d="M 1054 532 L 1076 492 L 1106 492 L 1120 472 L 1152 486 L 1172 516 L 1154 576 L 1066 580 Z" />
                <rect x="1090" y="504" width="15" height="24" fill="#2A1D12" />
                <rect x="1126" y="498" width="13" height="22" fill="#2A1D12" />
                {/* Foothill ridges */}
                <path d="M 1018 712 L 1058 655 L 1098 712 M 1058 655 L 1068 684 L 1050 694" fill="none" strokeWidth="2.2" />
                <path d="M 1086 732 L 1130 670 L 1174 732 M 1130 670 L 1141 700 L 1122 710" fill="none" strokeWidth="2.2" />
              </g>
              <text x="1114" y="608" textAnchor="middle" fill="#3B2918" fontSize="11.5" fontWeight="700" letterSpacing="1.2" fontFamily="Cinzel, serif">
                PETROVARADIN
              </text>

              {/* Engraved Bottom-Left Compass Rose (Dry Parchment Above Danube) */}
              <g transform="translate(72, 608)" stroke="#2A1D12" strokeWidth="1.3">
                <circle cx="0" cy="0" r="25" fill="#EFE2C8" fillOpacity="0.9" />
                <polygon points="0,-28 4.5,-4.5 0,0" fill="#2A1D12" />
                <polygon points="0,-28 -4.5,-4.5 0,0" fill="#D4BC93" />
                <polygon points="0,28 4.5,4.5 0,0" fill="#D4BC93" />
                <polygon points="0,28 -4.5,4.5 0,0" fill="#2A1D12" />
                <polygon points="28,0 4.5,4.5 0,0" fill="#2A1D12" />
                <polygon points="28,0 4.5,-4.5 0,0" fill="#D4BC93" />
                <polygon points="-28,0 -4.5,4.5 0,0" fill="#D4BC93" />
                <polygon points="-28,0 -4.5,-4.5 0,0" fill="#2A1D12" />
                <text x="0" y="-32" textAnchor="middle" fill="#2A1D12" fontSize="11.5" fontWeight="800" stroke="none" fontFamily="Cinzel, serif">
                  N
                </text>
              </g>

              {/* Faculty Aura Rings for Crowned Faculty */}
              {NOVI_SAD_FACULTIES.map((fac) =>
                hasFacultyCrown(fac.id) ? (
                  <circle
                    key={`aura-${fac.id}`}
                    cx={fac.mapX}
                    cy={fac.mapY}
                    r="56"
                    fill="url(#crown-aura)"
                  />
                ) : null,
              )}
            </svg>

            {/* Interactive Parchment Pins */}
            {NOVI_SAD_FACULTIES.map((fac) => {
              const facState = getFacultyState(fac.id);
              const crowned = hasFacultyCrown(fac.id);
              const crownedClan =
                crowned && facState?.topClanId
                  ? clans.find((c) => c.id === facState.topClanId)
                  : undefined;
              const topClan = crownedClan ?? getTopClanForFaculty(fac.id);
              const isSelected = fac.id === selectedFaculty.id;

              return (
                <button
                  key={fac.id}
                  type="button"
                  onClick={() => onSelectFaculty(fac.id)}
                  style={{
                    left: `${fac.mapX}px`,
                    top: `${fac.mapY}px`,
                  }}
                  title={
                    crowned && facState?.topClanName
                      ? `${fac.name} · Šampion Playoff-a: ${facState.topClanName}`
                      : fac.name
                  }
                  className={`absolute -translate-x-1/2 -translate-y-1/2 group flex flex-col items-center focus:outline-none transition-transform duration-150 ${
                    isSelected ? 'z-30 scale-110' : 'z-20 hover:scale-105'
                  }`}
                >
                  {crowned && (
                    <span className="mb-0.5 text-[#A36414] drop-shadow-[0_1px_4px_rgba(217,155,38,0.7)]">
                      <Crown className="w-5 h-5 fill-[#D99B26]" />
                    </span>
                  )}
                  <div
                    className={`p-1.5 rounded-xl border transition-colors shadow-sm ${
                      crowned
                        ? 'bg-[#FBF3DC] border-[#B47B2B] shadow-[0_0_16px_rgba(180,123,43,0.45)]'
                        : isSelected
                          ? 'bg-[#FBF5E8] border-[#9E2A2B] ring-2 ring-[#9E2A2B]/30'
                          : 'bg-[#F5ECD9]/95 border-[#7C5D3E] group-hover:border-[#2A1D12]'
                    }`}
                  >
                    {topClan ? (
                      <ClanCrestSvg config={topClan.crestConfig} size={36} />
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-[#E3CFAF] border border-[#9E805B] flex items-center justify-center">
                        <Shield className="w-4 h-4" style={{ color: fac.accentColor }} />
                      </div>
                    )}
                  </div>
                  <span
                    className={`mt-1 px-2 py-0.5 rounded text-xs font-bold whitespace-nowrap border shadow-xs ${
                      isSelected
                        ? 'bg-[#9E2A2B] text-[#FAF3E6] border-[#6E1A1B]'
                        : 'bg-[#F5ECD9]/95 text-[#2A1D12] border-[#9B7E58]'
                    }`}
                  >
                    {fac.shortName}
                  </span>
                  {crowned && facState?.topClanName && (
                    <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#FBF3DC]/95 border border-[#B47B2B] text-[10px] font-bold text-[#7A4A0B] whitespace-nowrap max-w-[130px] truncate shadow-xs">
                      {facState.topClanName}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Selected Faculty Parchment Folio & Internal Leaderboard */}
      <div className="lg:col-span-4 bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-5 flex flex-col justify-between shadow-[0_6px_22px_rgba(42,29,18,0.1)]">
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#6A5037]">
                <MapPin className="w-3.5 h-3.5 text-[#9E2A2B] shrink-0" />
                <span>{selectedFaculty.address}</span>
              </div>
              <h2 className="text-xl font-bold text-[#2A1D12] mt-1">
                {selectedFaculty.name}
              </h2>
            </div>
            {selectedFacultyCrowned && (
              <div className="flex flex-col items-end gap-0.5 text-xs font-bold text-[#9C6112] shrink-0 text-right">
                <span className="inline-flex items-center gap-1">
                  <Crown className="w-4 h-4 fill-[#D99B26]" />
                  Šampion
                </span>
                {selectedFacultyState?.topClanName && (
                  <span className="text-[11px] font-semibold text-[#7A4A0B] max-w-[140px] truncate">
                    {selectedFacultyState.topClanName}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-xs text-[#6A5037] border-y border-[#CEB792] py-2.5">
            <span>Interni poredak fakulteta</span>
            <span className="font-mono-nums text-[#3D2B1B] font-semibold">
              {facultyClans.length} klanova · #1 (min 5 čl.) ide u Playoff
            </span>
          </div>

          {facultyClans.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#5C442E] space-y-1.5">
              <p className="font-semibold text-[#2A1D12]">Još uvek nema kreiranih klanova na ovom fakultetu.</p>
              <p className="text-xs text-[#73593E] leading-relaxed">
                Prvi student koji registruje profil na smeru i godini ovog fakulteta automatski osniva klan i postaje lider.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {facultyClans.map((clan, idx) => {
                const isMyClan = userProfile?.clanId === clan.id;
                const canChallenge = isUserFaculty && !isMyClan;
                const isCrownWinner =
                  selectedFacultyCrowned && selectedFacultyState?.topClanId === clan.id;

                return (
                  <div
                    key={clan.id}
                    className={`p-3 rounded-xl border transition-colors ${
                      isMyClan
                        ? 'bg-[#B47B2B]/14 border-[#B47B2B]'
                        : 'bg-[#EAD9BC] border-[#C7AE88]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-6 text-center font-mono-nums text-sm font-bold ${
                          idx === 0 ? 'text-[#9E2A2B]' : 'text-[#6A5037]'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => onInspectClan(clan)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left group focus:outline-none"
                      >
                        <ClanCrestSvg config={clan.crestConfig} size={38} className="shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-[#2A1D12] group-hover:text-[#9E2A2B] transition-colors truncate">
                              {clan.name}
                            </span>
                            {isCrownWinner && (
                              <Crown
                                className="w-3.5 h-3.5 text-[#B47B2B] fill-[#D99B26] shrink-0"
                                aria-label="Pobednik prošlonedeljnog Playoff-a"
                              />
                            )}
                          </div>
                          <p className="text-[11px] text-[#5C442E] truncate">
                            {formatClanSubtitle(clan.departmentName, clan.studyYear)}
                          </p>
                          <div className="flex items-center gap-2 text-[11px] text-[#6A5037] font-mono-nums mt-0.5">
                            <span className="text-[#9E2A2B] font-bold">{clan.points} pts</span>
                            <span>·</span>
                            <span>{clan.wins}W / {clan.losses}L</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3 h-3" /> {clan.memberCount}
                            </span>
                          </div>
                        </div>
                      </button>
                    </div>

                    {canChallenge && (
                      <button
                        type="button"
                        onClick={() => onChallengeClan(clan)}
                        className="mt-2.5 w-full py-2 px-3 rounded-lg bg-[#9E2A2B] hover:bg-[#822021] text-[#FAF3E6] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                      >
                        <Swords className="w-3.5 h-3.5" />
                        Izazovi na 5v5 Klan Bitku
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-[#CEB792] text-xs text-[#6A5037] leading-relaxed">
          {isUserFaculty
            ? 'Tvoj klan pripada ovom fakultetu. Možeš pokrenuti 5v5 bitku protiv bilo kog drugog smera ili godine.'
            : 'Klan bitke se mogu igrati isključivo između klanova sa istog fakulteta. Subotom se #1 klanovi bore u Faks Ratu.'}
        </div>
      </div>
    </div>
  );
}
