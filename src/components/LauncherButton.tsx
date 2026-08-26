import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { IconDrop, IconShield } from "./icons";

const POSITION_STORAGE_KEY = "circledrop_launcher_position_v1";
const LAUNCHER_SIZE = 48;
const VIEWPORT_MARGIN = 8;
const DRAG_THRESHOLD_PX = 5;

interface LauncherPosition {
  x: number;
  y: number;
}

export interface LauncherButtonProps {
  unreadCount?: number;
  onToggle: (open: boolean) => void;
  isOpen: boolean;
}

export function LauncherButton({ unreadCount, onToggle, isOpen }: LauncherButtonProps) {
  const [pulse, setPulse] = useState(false);
  const [position, setPosition] = useState<LauncherPosition | null>(() => loadPosition());
  const positionRef = useRef(position);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  useEffect(() => {
    if (!unreadCount) return;
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 1200);
    return () => clearTimeout(t);
  }, [unreadCount]);

  useEffect(() => {
    const clampSavedPosition = () => {
      const current = positionRef.current;
      if (!current) return;
      const next = clampPosition(current.x, current.y);
      positionRef.current = next;
      setPosition(next);
      savePosition(next);
    };
    window.addEventListener("resize", clampSavedPosition);
    return () => window.removeEventListener("resize", clampSavedPosition);
  }, []);

  const handleClick = useCallback(() => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onToggle(!isOpen);
  }, [isOpen, onToggle]);

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const current = positionRef.current ?? { x: rect.left, y: rect.top };
    dragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: current.x,
      startY: current.y,
      moved: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }, []);

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startClientX;
    const dy = event.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    drag.moved = true;
    suppressClickRef.current = true;
    const next = clampPosition(drag.startX + dx, drag.startY + dy);
    positionRef.current = next;
    setPosition(next);
  }, []);

  const finishDrag = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved && positionRef.current) savePosition(positionRef.current);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    dragRef.current = null;
  }, []);

  const positionStyle: CSSProperties | undefined = position
    ? {
        left: position.x,
        top: position.y,
        right: "auto",
        bottom: "auto",
      }
    : undefined;

  return (
    <button
      type="button"
      className="cd-launcher"
      aria-label={isOpen ? "Close CircleDrop" : "Open CircleDrop"}
      aria-expanded={isOpen}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      title="Click to open · Drag to move"
      style={{
        ...positionStyle,
        ...(pulse ? { transform: "scale(1.08)" } : {}),
      }}
    >
      {isOpen ? <IconShield size={22} /> : <IconDrop size={22} />}
      {unreadCount && unreadCount > 0 ? (
        <span className="cd-launcher__badge" aria-hidden="true">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      ) : null}
    </button>
  );
}

function clampPosition(x: number, y: number): LauncherPosition {
  const maxX = Math.max(VIEWPORT_MARGIN, window.innerWidth - LAUNCHER_SIZE - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, window.innerHeight - LAUNCHER_SIZE - VIEWPORT_MARGIN);
  return {
    x: Math.min(Math.max(x, VIEWPORT_MARGIN), maxX),
    y: Math.min(Math.max(y, VIEWPORT_MARGIN), maxY),
  };
}

function loadPosition(): LauncherPosition | null {
  try {
    const raw = localStorage.getItem(POSITION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LauncherPosition>;
    if (!Number.isFinite(parsed.x) || !Number.isFinite(parsed.y)) return null;
    return clampPosition(Number(parsed.x), Number(parsed.y));
  } catch {
    return null;
  }
}

function savePosition(position: LauncherPosition): void {
  try {
    localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(position));
  } catch {
    // A blocked localStorage must not break the launcher.
  }
}
