"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  MAP_FLAG_SCALE,
  MAP_VIEWBOX,
  normalizeFlagSize,
  type MapConnection,
  type MapFlagSize,
  type ResolvedMapLocation,
} from "@/lib/map-locations";
import {
  connectionPairKey,
  getConnectionPhaseDelayMs,
  getConnectionRestartJitterMs,
  type ConnectionSlot,
  pickNextConnection,
  resolveConnectionPath,
  seedDiverseConnections,
  VISIBLE_CONNECTION_COUNT,
} from "@/lib/map-connections";
import { AnimatedMapConnection } from "@/components/sections/AnimatedMapConnection";
import { MapLocationInfoPanel } from "@/components/sections/MapLocationInfoPanel";
import { CountryFlag } from "@/components/ui/country-flag";
import { screenToSvg } from "@/lib/svg-coords";
import { cn } from "@/lib/utils";

const AUTO_CYCLE_INTERVAL_MS = 7000;
/** Keep the same info card briefly after deselect before advancing the cycle. */
const DESELECT_HOLD_MS = 900;
const SELECTION_FADE_MS = 350;
const FLAG_WIDTH_RATIO = 0.044;
const FLAG_OFFSET_RATIO = 0.022;
const FLAG_MIN_WIDTH_PX = 14;
const FLAG_MAX_WIDTH_PX = 28;
const ARROW_KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export interface InteractiveWorldMapProps {
  locations: ResolvedMapLocation[];
  mapAlt: string;
  connections?: MapConnection[];
  showConnections?: boolean;
  /** Public map: also show the green pin dot under flags (default: flags only). */
  showPinDots?: boolean;
  flagSize?: MapFlagSize;
  editable?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onMove?: (id: string, x: number, y: number) => void;
  onMapClick?: (x: number, y: number) => void;
}

export function InteractiveWorldMap({
  locations,
  mapAlt,
  connections,
  showConnections = true,
  showPinDots = false,
  flagSize,
  editable = false,
  selectedId = null,
  onSelect,
  onMove,
  onMapClick,
}: InteractiveWorldMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [manualMode, setManualMode] = useState(false);
  /** Click pins the country until unlocked (second click / background). */
  const [selectionLocked, setSelectionLocked] = useState(false);
  /** After deselect, keep the card but shrink the flag until the next cycle step. */
  const [suppressFlagEmphasis, setSuppressFlagEmphasis] = useState(false);
  const [isTouch, setIsTouch] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
  const [connectionSlots, setConnectionSlots] = useState<ConnectionSlot[]>([]);
  const [connectionDelays, setConnectionDelays] = useState<Record<number, number>>(
    {}
  );
  const locationsRef = useRef(locations);
  useLayoutEffect(() => {
    locationsRef.current = locations;
  });
  const activeIdRef = useRef(activeId);
  useLayoutEffect(() => {
    activeIdRef.current = activeId;
  });

  const highlightedId = editable ? selectedId : activeId;
  const autoPlayEnabled =
    !editable && !manualMode && !prefersReducedMotion && !isTouch;
  /** Connection draw/erase runs independently of country hover/auto-cycle. */
  const connectionAnimationEnabled = !editable && !prefersReducedMotion;

  const locationIdsKey = useMemo(
    () => locations.map((location) => location.id).join(","),
    [locations]
  );

  const connectionsKey = useMemo(
    () =>
      connections?.map((connection) => `${connection.from}:${connection.to}`).join("|") ??
      "",
    [connections]
  );

  const factoriesKey = useMemo(
    () =>
      locations
        .map(
          (location) =>
            `${location.id}:${location.hasFactories ? 1 : 0}:${location.sendOnly ? 1 : 0}`
        )
        .join(","),
    [locations]
  );

  useEffect(() => {
    const currentLocations = locationsRef.current;

    if (currentLocations.length < 2) {
      setConnectionSlots([]);
      setConnectionDelays({});
      return;
    }

    const seeded = seedDiverseConnections(
      currentLocations,
      VISIBLE_CONNECTION_COUNT,
      connections
    );

    const slots: ConnectionSlot[] = seeded.map((connection, index) => ({
      slotId: index,
      from: connection.from,
      to: connection.to,
      cycle: 0,
    }));

    setConnectionSlots(slots);
    setConnectionDelays(
      Object.fromEntries(
        slots.map((slot) => [
          slot.slotId,
          getConnectionPhaseDelayMs(slot.slotId, slots.length),
        ])
      )
    );
  }, [locationIdsKey, connectionsKey, connections, factoriesKey]);

  const handleConnectionCycleComplete = useCallback(
    (slotId: number) => {
      setConnectionSlots((current) => {
        const slot = current.find((item) => item.slotId === slotId);
        if (!slot) return current;

        const occupiedDestinations = new Set<string>();
        for (const item of current) {
          if (item.slotId === slotId) continue;
          occupiedDestinations.add(item.to);
        }

        const next = pickNextConnection(locationsRef.current, {
          occupiedDestinations,
          avoidPairKey: connectionPairKey(slot.from, slot.to),
          preferHubId: slot.from,
          connections,
        });

        if (!next) return current;

        return current.map((item) =>
          item.slotId === slotId
            ? {
                ...item,
                from: next.from,
                to: next.to,
                cycle: item.cycle + 1,
              }
            : item
        );
      });

      // Keep phases desynced with a short organic pause — never restart all at 0.
      setConnectionDelays((current) => ({
        ...current,
        [slotId]: getConnectionRestartJitterMs(),
      }));
    },
    [connections]
  );

  const renderedConnections = useMemo(() => {
    return connectionSlots.flatMap((slot) => {
      const pathD = resolveConnectionPath(
        { from: slot.from, to: slot.to },
        locations,
        MAP_VIEWBOX
      );
      if (!pathD) return [];
      return [
        {
          ...slot,
          pathD,
          delayMs: connectionDelays[slot.slotId] ?? 0,
        },
      ];
    });
  }, [connectionSlots, connectionDelays, locations]);

  const flagScale = MAP_FLAG_SCALE[normalizeFlagSize(flagSize)];
  const flagWidth =
    (mapSize.width > 0
      ? Math.min(
          FLAG_MAX_WIDTH_PX,
          Math.max(FLAG_MIN_WIDTH_PX, mapSize.width * FLAG_WIDTH_RATIO)
        )
      : FLAG_MAX_WIDTH_PX) * flagScale;
  const flagOffset =
    mapSize.height > 0
      ? Math.max(4, mapSize.height * FLAG_OFFSET_RATIO)
      : 10;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      setMapSize({
        width: container.clientWidth,
        height: container.clientHeight,
      });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- matchMedia is only available after hydration
    setIsTouch(window.matchMedia("(hover: none)").matches);
    setPrefersReducedMotion(
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }, []);

  const clearResumeTimer = useCallback(() => {
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }, []);

  const unlockSelection = useCallback(() => {
    clearResumeTimer();
    // Contract the flag now, but keep the same country on the info card briefly.
    setSelectionLocked(false);
    setSuppressFlagEmphasis(true);
    setManualMode(true);

    resumeTimerRef.current = setTimeout(() => {
      resumeTimerRef.current = null;
      const list = locationsRef.current;
      if (list.length > 0) {
        const currentIndex = list.findIndex(
          (location) => location.id === activeIdRef.current
        );
        const nextIndex =
          currentIndex < 0 ? 0 : (currentIndex + 1) % list.length;
        setActiveId(list[nextIndex]!.id);
      }
      setSuppressFlagEmphasis(false);
      setManualMode(false);
    }, DESELECT_HOLD_MS);
  }, [clearResumeTimer]);

  useEffect(() => () => clearResumeTimer(), [clearResumeTimer]);

  useEffect(() => {
    if (locations.length === 0) return;
    if (activeIdRef.current) return;
    setActiveId(locations[0]!.id);
  }, [locations]);

  useEffect(() => {
    if (!autoPlayEnabled || locations.length === 0) return;

    let index = locations.findIndex(
      (location) => location.id === activeIdRef.current
    );
    if (index < 0) index = 0;
    setActiveId(locations[index]!.id);

    const interval = window.setInterval(() => {
      index = (index + 1) % locations.length;
      setActiveId(locations[index]!.id);
    }, AUTO_CYCLE_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, [autoPlayEnabled, locations]);

  const handleManualSelect = useCallback(
    (id: string) => {
      if (editable) {
        onSelect?.(id);
        return;
      }

      clearResumeTimer();

      // Second click on the same pin → shrink flag, keep card, then advance.
      if (selectionLocked && activeId === id) {
        unlockSelection();
        return;
      }

      setSelectionLocked(true);
      setSuppressFlagEmphasis(false);
      setManualMode(true);
      setActiveId(id);
    },
    [
      activeId,
      clearResumeTimer,
      editable,
      onSelect,
      selectionLocked,
      unlockSelection,
    ]
  );

  const handleBackgroundClick = useCallback(() => {
    if (editable) return;
    if (!selectionLocked) return;
    unlockSelection();
  }, [editable, selectionLocked, unlockSelection]);

  const handleSvgClick = useCallback(
    (event: React.MouseEvent<SVGRectElement>) => {
      if (editable) {
        if (!onMapClick || !svgRef.current) return;
        const coords = screenToSvg(
          svgRef.current,
          event.clientX,
          event.clientY
        );
        onMapClick(coords.x, coords.y);
        return;
      }
      handleBackgroundClick();
    },
    [editable, handleBackgroundClick, onMapClick]
  );

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<Element>, id: string) => {
      if (!editable || !onMove || !svgRef.current) return;

      event.preventDefault();
      event.stopPropagation();
      onSelect?.(id);
      setDraggingId(id);

      const target = event.currentTarget as SVGGElement;
      target.setPointerCapture(event.pointerId);

      // Keep the grabbed point (flag or dot) under the cursor: remember pointer - pin.
      const pin = locationsRef.current.find((item) => item.id === id);
      const start = screenToSvg(svgRef.current, event.clientX, event.clientY);
      const offsetX = pin ? start.x - pin.x : 0;
      const offsetY = pin ? start.y - pin.y : 0;

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (!svgRef.current) return;
        const coords = screenToSvg(
          svgRef.current,
          moveEvent.clientX,
          moveEvent.clientY
        );
        onMove(
          id,
          Math.min(MAP_VIEWBOX.width, Math.max(0, coords.x - offsetX)),
          Math.min(MAP_VIEWBOX.height, Math.max(0, coords.y - offsetY))
        );
      };

      const handlePointerUp = () => {
        target.releasePointerCapture(event.pointerId);
        setDraggingId(null);
        target.removeEventListener("pointermove", handlePointerMove);
        target.removeEventListener("pointerup", handlePointerUp);
        target.removeEventListener("pointercancel", handlePointerUp);
      };

      target.addEventListener("pointermove", handlePointerMove);
      target.addEventListener("pointerup", handlePointerUp);
      target.addEventListener("pointercancel", handlePointerUp);
    },
    [editable, onMove, onSelect]
  );

  const activeLocation =
    locations.find((loc) => loc.id === highlightedId) ?? locations[0] ?? null;

  return (
    <div className="flex flex-col gap-2 md:gap-3">
      <div
        ref={containerRef}
        className="relative mx-auto w-full"
        style={{ aspectRatio: `${MAP_VIEWBOX.width} / ${MAP_VIEWBOX.height}` }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${MAP_VIEWBOX.width} ${MAP_VIEWBOX.height}`}
          className={cn("h-full w-full", editable && "cursor-crosshair touch-none")}
          role="img"
          aria-label={mapAlt}
        >
        <rect
          x={0}
          y={0}
          width={MAP_VIEWBOX.width}
          height={MAP_VIEWBOX.height}
          fill="transparent"
          onClick={handleSvgClick}
        />
        <image
          href="/assets/world-map.svg"
          width={MAP_VIEWBOX.width}
          height={MAP_VIEWBOX.height}
          preserveAspectRatio="xMidYMid meet"
          pointerEvents="none"
        />

        {showConnections && renderedConnections.length > 0 && (
          <g className="map-connections" pointerEvents="none" aria-hidden>
            {renderedConnections.map((connection) => (
              <AnimatedMapConnection
                key={`${connection.slotId}-${connection.cycle}-${connection.from}-${connection.to}`}
                pathD={connection.pathD}
                animate={connectionAnimationEnabled}
                delayMs={
                  connectionAnimationEnabled ? connection.delayMs : 0
                }
                onCycleComplete={
                  connectionAnimationEnabled
                    ? () => handleConnectionCycleComplete(connection.slotId)
                    : undefined
                }
              />
            ))}
          </g>
        )}

        {locations.map((location) => {
          const isActive = highlightedId === location.id;
          const isDragging = draggingId === location.id;
          const label = location.country;

          return (
            <g
              key={location.id}
              className={cn(
                editable
                  ? "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-oboya-blue-light"
                  : "outline-none focus:outline-none focus-visible:outline-none",
                editable ? "cursor-grab" : "cursor-pointer",
                isDragging && "cursor-grabbing"
              )}
              style={editable ? undefined : { outline: "none" }}
              onMouseDown={(event) => {
                // Prevent browser focus ring ("selection box") on click.
                if (!editable) event.preventDefault();
              }}
              onClick={(event) => {
                event.stopPropagation();
                if (editable) {
                  onSelect?.(location.id);
                } else {
                  handleManualSelect(location.id);
                }
              }}
              onPointerDown={(event) => handlePointerDown(event, location.id)}
              onKeyDown={(event) => {
                const arrow = ARROW_KEYS[event.key];
                if (editable && onMove && arrow) {
                  event.preventDefault();
                  const step = event.shiftKey ? 5 : 1;
                  onMove(
                    location.id,
                    Math.min(MAP_VIEWBOX.width, Math.max(0, location.x + arrow[0] * step)),
                    Math.min(MAP_VIEWBOX.height, Math.max(0, location.y + arrow[1] * step))
                  );
                  return;
                }
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  if (editable) {
                    onSelect?.(location.id);
                  } else {
                    handleManualSelect(location.id);
                  }
                }
              }}
              role="button"
              tabIndex={0}
              aria-label={label}
              aria-pressed={isActive}
            >
              <circle
                cx={location.x}
                cy={location.y}
                r={editable ? 22 : 20}
                fill="transparent"
                className="pointer-events-auto touch-manipulation"
              />
              {/* Public map: the flag alone marks the country; the dot stays in the
                  admin editor (placement) and for countries without a flag. */}
              {editable || showPinDots || !location.flag ? (
              <circle
                cx={location.x}
                cy={location.y}
                r={5}
                stroke="#ffffff"
                strokeWidth={1.5}
                className={cn(
                  "pointer-events-none fill-oboya-green transition-opacity duration-300 ease-in-out",
                  isActive ? "opacity-100" : "opacity-70",
                  editable && isActive && "fill-oboya-blue-dark"
                )}
              />
              ) : null}
            </g>
          );
        })}
      </svg>

      {locations.map((location) => {
        if (!location.flag) return null;

        const leftPercent = (location.x / MAP_VIEWBOX.width) * 100;
        const topPercent = (location.y / MAP_VIEWBOX.height) * 100;
        const isEmphasized =
          highlightedId === location.id && !suppressFlagEmphasis;
        const pinned = editable || showPinDots;

        // Public map: keep the (emphasized) flag fully inside the map box.
        let left = `${leftPercent}%`;
        let top = pinned ? `calc(${topPercent}% - ${flagOffset}px)` : `${topPercent}%`;
        if (!editable && mapSize.width > 0 && mapSize.height > 0) {
          const h = flagWidth / 1.5;
          const padX = (flagWidth * 1.35) / 2;
          const padY = (h * 1.35) / 2;
          const clamp = (v: number, lo: number, hi: number) =>
            Math.min(Math.max(v, lo), Math.max(lo, hi));
          const cx = clamp((leftPercent / 100) * mapSize.width, padX, mapSize.width - padX);
          // Vertical centre of the flag box.
          const cy0 = (topPercent / 100) * mapSize.height - (pinned ? flagOffset + h / 2 : 0);
          const cy = clamp(cy0, padY, mapSize.height - padY);
          left = `${cx}px`;
          top = `${pinned ? cy + h / 2 : cy}px`;
        }

        return (
          <div
            key={`flag-${location.id}`}
            className={cn(
              editable ? "pointer-events-auto cursor-grab touch-none" : "pointer-events-none",
              "absolute z-[1] aspect-[3/2] -translate-x-1/2 overflow-hidden",
              editable || showPinDots ? "-translate-y-full" : "-translate-y-1/2",
              "rounded-[2px] border border-white/90 leading-none shadow-sm transition-transform duration-200 ease-out",
              isEmphasized && "z-[2] scale-[1.35]"
            )}
            style={{
              left,
              top,
              width: `${flagWidth}px`,
            }}
            aria-hidden
            onPointerDown={
              editable ? (event) => handlePointerDown(event, location.id) : undefined
            }
          >
            <CountryFlag code={location.flag} className="h-full w-full" />
          </div>
        );
      })}
      </div>

      {!editable && (
        <div className="relative mx-auto w-full max-w-4xl md:min-h-[10.25rem] md:max-w-5xl">
          {activeLocation ? (
            <MapLocationInfoPanel
              location={activeLocation}
              fadeDuration={prefersReducedMotion ? 0 : SELECTION_FADE_MS}
              className="w-full md:absolute md:inset-x-0 md:top-0"
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
