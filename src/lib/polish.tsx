"use client";

/**
 * Bundle Optimization & Performance
 *
 * Code splitting, lazy loading, tree shaking, and performance utilities
 */

import { useEffect, useRef, useState, useCallback, useId, useSyncExternalStore } from "react";

import * as React from "react";

/** `layout-shift` entries are not in TypeScript's DOM lib yet. */
interface LayoutShiftEntry extends PerformanceEntry {
  value: number;
  hadRecentInput: boolean;
}

/** Chrome-only `performance.memory` extension. */
interface PerformanceMemory {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

function getPerformanceMemory(): PerformanceMemory | undefined {
  return (performance as Performance & { memory?: PerformanceMemory }).memory;
}

/** The gtag() global injected by the Google Analytics snippet. */
type Gtag = (command: string, action: string, params: Record<string, unknown>) => void;

function getGtag(): Gtag | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { gtag?: Gtag }).gtag;
}

/**
 * Lazy load components with loading states
 */
// React.lazy's own signature constrains T to ComponentType<any>, so the generic
// bound has to match it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends React.ComponentType<any>>(
  importFn: () => Promise<{ default: T }>,
  retries = 3,
  retryDelay = 1000
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    for (let i = 0; i < retries; i++) {
      try {
        return await importFn();
      } catch (error) {
        if (i === retries - 1) throw error;
        await new Promise((resolve) => setTimeout(resolve, retryDelay * (i + 1)));
      }
    }
    throw new Error("Failed to load component after retries");
  });
}

/**
 * Preload critical resources
 */
export function preloadResources(resources: string[]): void {
  resources.forEach((resource) => {
    const link = document.createElement("link");
    link.rel = "preload";
    link.href = resource;
    link.as = resource.endsWith(".js") ? "script" : resource.endsWith(".css") ? "style" : "fetch";
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  });
}

/**
 * Prefetch routes for faster navigation
 */
export function prefetchRoute(route: string): void {
  const link = document.createElement("link");
  link.rel = "prefetch";
  link.href = route;
  document.head.appendChild(link);
}

/**
 * Dynamic import with caching
 */
const importCache = new Map<string, Promise<unknown>>();

export function cachedImport<T>(key: string, importFn: () => Promise<T>): Promise<T> {
  if (!importCache.has(key)) {
    importCache.set(key, importFn());
  }
  return importCache.get(key)! as Promise<T>;
}

/**
 * Bundle analyzer helper - track chunk sizes
 */
export function trackChunkLoad(chunkName: string, startTime: number): void {
  const duration = performance.now() - startTime;
  getGtag()?.("event", "chunk_load", {
    chunk_name: chunkName,
    load_time: duration,
  });
  console.log(`[Bundle] Chunk "${chunkName}" loaded in ${duration.toFixed(2)}ms`);
}

/**
 * Resource hints for critical assets
 */
export function addResourceHints(): void {
  if (typeof document === "undefined") return;

  // DNS prefetch for external domains
  const domains = [
    "https://fonts.googleapis.com",
    "https://fonts.gstatic.com",
    "https://cdn.jsdelivr.net",
    "https://unpkg.com",
  ];

  domains.forEach((domain) => {
    const link = document.createElement("link");
    link.rel = "dns-prefetch";
    link.href = domain;
    document.head.appendChild(link);
  });

  // Preconnect for critical origins
  const criticalOrigins = [
    "https://fonts.googleapis.com",
    "https://fonts.gstatic.com",
  ];

  criticalOrigins.forEach((origin) => {
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = origin;
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  });
}

/**
 * Image optimization utilities
 */
export function getOptimizedImageUrl(
  src: string,
  width: number,
  height: number,
  quality = 80,
  format = "webp"
): string {
  // In production, this would use your image CDN
  // For now, return original with query params
  const params = new URLSearchParams({
    w: width.toString(),
    h: height.toString(),
    q: quality.toString(),
    f: format,
  });
  return `${src}?${params.toString()}`;
}

export function generateSrcSet(
  src: string,
  widths: number[],
  height: number
): string {
  return widths
    .map((w) => `${getOptimizedImageUrl(src, w, height)} ${w}w`)
    .join(", ");
}

/**
 * Code splitting strategies
 */
export const chunkGroups = {
  // Game chunks - loaded on demand
  games: {
    slots: ["aztec-gold", "aztec", "solara", "ayutthaya", "mahjong", "naga-fortune", "candy-wonder"],
    points: ["crash", "mines", "plinko", "dice", "wheel", "limbo", "roulette", "blackjack", "baccarat"],
    arcade: ["chicken", "tower", "dragontower", "fishing", "penalty"],
    tables: ["craps", "sicbo", "pokdeng", "fantan", "videopoker"],
  },

  // Feature chunks
  features: {
    chat: ["chat"],
    tournaments: ["tournament"],
    leaderboards: ["leaderboard"],
    provablyFair: ["provably-fair"],
    rtpStats: ["rtp-stats"],
    realtime: ["realtime"],
  },

  // Admin chunks
  admin: {
    monitor: ["game-monitor"],
    rtpCert: ["rtp-certification"],
    sessionReplay: ["session-replay"],
    fraudDetection: ["fraud-detection"],
  },
};

/**
 * Web Vitals tracking
 */
export function trackWebVitals(): void {
  if (typeof window === "undefined") return;

  // LCP
  new PerformanceObserver((entryList) => {
    const entries = entryList.getEntries();
    const lastEntry = entries[entries.length - 1];
    console.log("[WebVitals] LCP:", lastEntry.startTime);
    sendToAnalytics("LCP", lastEntry.startTime);
  }).observe({ type: "largest-contentful-paint", buffered: true });

  // FID
  new PerformanceObserver((entryList) => {
    const entries = entryList.getEntries();
    entries.forEach((entry) => {
      const firstInput = entry as PerformanceEventTiming;
      const fid = firstInput.processingStart - firstInput.startTime;
      console.log("[WebVitals] FID:", fid);
      sendToAnalytics("FID", fid);
    });
  }).observe({ type: "first-input", buffered: true });

  // CLS
  let clsValue = 0;
  new PerformanceObserver((entryList) => {
    const entries = entryList.getEntries();
    entries.forEach((entry) => {
      const shift = entry as LayoutShiftEntry;
      if (!shift.hadRecentInput) {
        clsValue += shift.value;
      }
    });
    console.log("[WebVitals] CLS:", clsValue);
    sendToAnalytics("CLS", clsValue);
  }).observe({ type: "layout-shift", buffered: true });

  // TTFB
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
  if (navigation) {
    console.log("[WebVitals] TTFB:", navigation.responseStart - navigation.requestStart);
    sendToAnalytics("TTFB", navigation.responseStart - navigation.requestStart);
  }
}

function sendToAnalytics(metric: string, value: number): void {
  const gtag = getGtag();
  if (gtag) {
    gtag("event", "web_vital", {
      metric_name: metric,
      metric_value: Math.round(value),
      metric_delta: value,
    });
  }
}

/**
 * Memory usage monitoring
 */
export function monitorMemory(): void {
  if (typeof window === "undefined" || !getPerformanceMemory()) return;

  setInterval(() => {
    const memory = getPerformanceMemory();
    if (!memory) return;
    const used = memory.usedJSHeapSize / 1024 / 1024;
    const total = memory.totalJSHeapSize / 1024 / 1024;
    const limit = memory.jsHeapSizeLimit / 1024 / 1024;

    if (used / limit > 0.8) {
      console.warn("[Memory] High memory usage:", { used: used.toFixed(2), total: total.toFixed(2), limit: limit.toFixed(2) });
    }
  }, 30000);
}

/**
 * Bundle size reporting
 */
export function reportBundleSizes(): void {
  if (typeof window === "undefined") return;

  const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  const jsResources = resources.filter((r) => r.name.endsWith(".js"));
  const cssResources = resources.filter((r) => r.name.endsWith(".css"));

  const totalJS = jsResources.reduce((sum, r) => sum + (r.transferSize || 0), 0);
  const totalCSS = cssResources.reduce((sum, r) => sum + (r.transferSize || 0), 0);

  console.log("[Bundle] Total JS:", (totalJS / 1024).toFixed(2), "KB");
  console.log("[Bundle] Total CSS:", (totalCSS / 1024).toFixed(2), "KB");

  // Report large chunks
  jsResources
    .filter((r) => (r.transferSize || 0) > 100 * 1024)
    .forEach((r) => {
      console.log("[Bundle] Large chunk:", r.name, (r.transferSize! / 1024).toFixed(2), "KB");
    });
}

/**
 * Critical CSS extraction helper
 */
export function extractCriticalCSS(css: string): string {
  // In production, use a tool like critical or penthouse
  // This is a simplified version
  const criticalSelectors = [
    "body",
    "html",
    ".game-container",
    ".bet-panel",
    ".game-stage",
    ".mobile-play-bar",
    ".header",
    ".navigation",
  ];

  return css
    .split("}")
    .filter((rule) => criticalSelectors.some((sel) => rule.includes(sel)))
    .join("}") + "}";
}

/**
 * Service Worker registration for offline support
 */
export function registerServiceWorker(swUrl: string): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }

  return navigator.serviceWorker.register(swUrl).then(
    (registration) => {
      console.log("[SW] Registered:", registration.scope);
      return registration;
    },
    (error) => {
      console.error("[SW] Registration failed:", error);
      return null;
    }
  );
}

/**
 * Performance budget enforcement
 */
export interface PerformanceBudget {
  maxBundleSize: number; // KB
  maxChunkSize: number; // KB
  maxLoadTime: number; // ms
  maxTTFB: number; // ms
  maxLCP: number; // ms
  maxFID: number; // ms
  maxCLS: number; // score
}

export const defaultPerformanceBudget: PerformanceBudget = {
  maxBundleSize: 500,
  maxChunkSize: 150,
  maxLoadTime: 3000,
  maxTTFB: 600,
  maxLCP: 2500,
  maxFID: 100,
  maxCLS: 0.1,
};

export function checkPerformanceBudget(budget: PerformanceBudget = defaultPerformanceBudget): boolean {
  if (typeof window === "undefined") return true;

  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
  let passed = true;

  if (navigation) {
    const loadTime = navigation.loadEventEnd - navigation.fetchStart;
    const ttfb = navigation.responseStart - navigation.requestStart;

    if (loadTime > budget.maxLoadTime) {
      console.warn(`[Budget] Load time exceeded: ${loadTime}ms > ${budget.maxLoadTime}ms`);
      passed = false;
    }
    if (ttfb > budget.maxTTFB) {
      console.warn(`[Budget] TTFB exceeded: ${ttfb}ms > ${budget.maxTTFB}ms`);
      passed = false;
    }
  }

  // Check bundle sizes from resource timing
  const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  const jsResources = resources.filter((r) => r.name.endsWith(".js"));
  const totalJS = jsResources.reduce((sum, r) => sum + (r.transferSize || 0), 0);

  if (totalJS / 1024 > budget.maxBundleSize) {
    console.warn(`[Budget] Bundle size exceeded: ${(totalJS / 1024).toFixed(2)}KB > ${budget.maxBundleSize}KB`);
    passed = false;
  }

  return passed;
}

/**
 * React hook for performance monitoring
 */
export function usePerformanceMonitor() {
  const [metrics, setMetrics] = useState<{
    loadTime: number;
    ttfb: number;
    lcp: number;
    fid: number;
    cls: number;
    memory: { used: number; total: number; limit: number } | null;
  }>({
    loadTime: 0,
    ttfb: 0,
    lcp: 0,
    fid: 0,
    cls: 0,
    memory: null,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Navigation timing
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    if (navigation) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- navigation timing is browser-only, so it cannot seed initial state without a hydration mismatch.
      setMetrics((prev) => ({
        ...prev,
        loadTime: navigation.loadEventEnd - navigation.fetchStart,
        ttfb: navigation.responseStart - navigation.requestStart,
      }));
    }

    // LCP
    const lcpObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      setMetrics((prev) => ({ ...prev, lcp: last.startTime }));
    });
    lcpObserver.observe({ type: "largest-contentful-paint", buffered: true });

    // FID
    const fidObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      entries.forEach((entry) => {
        const firstInput = entry as PerformanceEventTiming;
        setMetrics((prev) => ({ ...prev, fid: firstInput.processingStart - firstInput.startTime }));
      });
    });
    fidObserver.observe({ type: "first-input", buffered: true });

    // CLS
    let clsValue = 0;
    const clsObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      entries.forEach((entry) => {
        const shift = entry as LayoutShiftEntry;
        if (!shift.hadRecentInput) {
          clsValue += shift.value;
          setMetrics((prev) => ({ ...prev, cls: clsValue }));
        }
      });
    });
    clsObserver.observe({ type: "layout-shift", buffered: true });

    // Memory
    const memoryInterval = setInterval(() => {
      const mem = getPerformanceMemory();
      if (mem) {
        setMetrics((prev) => ({
          ...prev,
          memory: {
            used: mem.usedJSHeapSize / 1024 / 1024,
            total: mem.totalJSHeapSize / 1024 / 1024,
            limit: mem.jsHeapSizeLimit / 1024 / 1024,
          },
        }));
      }
    }, 10000);

    return () => {
      lcpObserver.disconnect();
      fidObserver.disconnect();
      clsObserver.disconnect();
      clearInterval(memoryInterval);
    };
  }, []);

  return metrics;
}

/**
 * Loading States & Skeletons
 *
 * Per-game loading with progress, skeleton screens, and error boundaries
 */

/**
 * Skeleton loader components
 */
export interface SkeletonProps {
  variant?: "text" | "circular" | "rectangular" | "card" | "game-stage" | "bet-panel";
  width?: string | number;
  height?: string | number;
  animation?: "pulse" | "wave" | "none";
  className?: string;
  style?: React.CSSProperties;
}

export function Skeleton({ variant = "rectangular", width = "100%", height = "1rem", animation = "pulse", className = "", style = {} }: SkeletonProps) {
  const baseStyle: React.CSSProperties = {
    width,
    height,
    background: "linear-gradient(90deg, rgba(255,255,255,0.05) 25%, rgba(255,255,255,0.1) 50%, rgba(255,255,255,0.05) 75%)",
    backgroundSize: "200% 100%",
    borderRadius: variant === "circular" ? "50%" : variant === "text" ? "4px" : "8px",
    animation: animation === "pulse" ? "skeleton-pulse 1.5s ease-in-out infinite" : animation === "wave" ? "skeleton-wave 1.5s ease-in-out infinite" : "none",
  };

  const variantStyles: Record<string, React.CSSProperties> = {
    text: { height: "1rem", borderRadius: "4px" },
    circular: { borderRadius: "50%", width: height, height },
    card: { width: "100%", height: "200px", borderRadius: "12px" },
    "game-stage": { width: "100%", height: "384px", borderRadius: "16px" },
    "bet-panel": { width: "100%", height: "320px", borderRadius: "16px" },
  };

  return (
    <div
      className={`skeleton ${className}`}
      style={{ ...baseStyle, ...variantStyles[variant], ...style }}
      aria-hidden="true"
    />
  );
}

/**
 * Game loading skeleton
 */
export function GameLoadingSkeleton({ gameType = "slots" }: { gameType?: "slots" | "points" | "tables" | "arcade" }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: 16 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Skeleton variant="text" width="40%" height="1.5rem" />
        <Skeleton variant="circular" width={40} height={40} />
      </div>

      {/* Game stage */}
      <Skeleton variant="game-stage" />

      {/* Bet panel */}
      <Skeleton variant="bet-panel" />

      {/* Stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
        <Skeleton variant="text" width="80%" height="2rem" />
        <Skeleton variant="text" width="80%" height="2rem" />
        <Skeleton variant="text" width="80%" height="2rem" />
      </div>

      {/* History */}
      <div style={{ marginTop: 16 }}>
        <Skeleton variant="text" width="30%" height="1rem" />
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} variant="text" width="100%" height="2.5rem" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Progressive loading with progress indicator
 */
export interface ProgressiveLoaderProps {
  children: React.ReactNode;
  loading: boolean;
  progress?: number; // 0-100
  loadingText?: string;
  showProgress?: boolean;
  skeleton?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export function ProgressiveLoader({ children, loading, progress = 0, loadingText = "Loading...", showProgress = true, skeleton, className = "", style = {} }: ProgressiveLoaderProps) {
  if (!loading) return <>{children}</>;

  return (
    <div className={`progressive-loader ${className}`} style={{ position: "relative", minHeight: 200, ...style }}>
      {skeleton || <GameLoadingSkeleton />}

      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "rgba(13,17,23,0.9)", zIndex: 10, borderRadius: "inherit" }}>
        <div style={{ width: 60, height: 60, borderRadius: "50%", border: "3px solid rgba(34,211,238,0.2)", borderTopColor: "#22d3ee", animation: "spin 1s linear infinite" }} />
        <div style={{ marginTop: 16, fontWeight: 600, fontSize: 14 }}>{loadingText}</div>
        {showProgress && (
          <div style={{ marginTop: 12, width: 200, height: 6, background: "rgba(255,255,255,0.1)", borderRadius: 3, overflow: "hidden" }}>
            <div style={{ width: `${progress}%`, height: "100%", background: "linear-gradient(90deg, #22d3ee, #a78bfa)", borderRadius: 3, transition: "width 0.3s" }} />
          </div>
        )}
        {showProgress && <div style={{ marginTop: 8, fontSize: 12, color: "rgba(255,255,255,0.5)" }}>{progress}%</div>}
      </div>

      <style jsx>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}

/**
 * Lazy load with progressive enhancement
 */
export function useProgressiveLoad<T>(
  loadFn: () => Promise<T>,
  deps: React.DependencyList = []
): { data: T | null; loading: boolean; progress: number; error: Error | null; retry: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<Error | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setProgress(0);
    setError(null);

    abortRef.current = new AbortController();

    try {
      // Simulate progress updates
      const progressInterval = setInterval(() => {
        setProgress((p) => Math.min(p + 10, 90));
      }, 100);

      const result = await loadFn();

      clearInterval(progressInterval);
      setProgress(100);
      setData(result);
    } catch (err) {
      if (!(err instanceof Error) || err.name !== "AbortError") {
        setError(err instanceof Error ? err : new Error(String(err)));
      }
    } finally {
      setLoading(false);
    }
  }, [loadFn]);

  const retry = useCallback(() => {
    load();
  }, [load]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data load, same pattern as the other loading hooks.
    load();
    return () => {
      abortRef.current?.abort();
    };
  }, deps);

  return { data, loading, progress, error, retry };
}

/**
 * Image lazy loading with blur placeholder
 */
export interface LazyImageProps {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  placeholder?: string;
  blur?: boolean;
  className?: string;
  style?: React.CSSProperties;
  onLoad?: () => void;
  onError?: () => void;
}

export function LazyImage({ src, alt, width, height, placeholder, blur = true, className = "", style = {}, onLoad, onError }: LazyImageProps) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const img = new Image();
            img.src = src;
            img.onload = () => {
              setLoaded(true);
              onLoad?.();
            };
            img.onerror = () => {
              setError(true);
              setLoaded(true);
              onError?.();
            };
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "100px" }
    );

    if (imgRef.current) {
      observer.observe(imgRef.current);
    }

    return () => observer.disconnect();
  }, [src]);

  if (error) {
    return (
      <div
        ref={imgRef}
        className={className}
        style={{
          width,
          height,
          background: "rgba(255,255,255,0.05)",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "rgba(255,255,255,0.3)",
          ...style,
        }}
      >
        🖼️ Failed to load
      </div>
    );
  }

  return (
    <div className={className} style={{ position: "relative", width, height, ...style }}>
      {placeholder && !loaded && (
        <img
          src={placeholder}
          alt=""
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: blur ? "blur(20px)" : "none",
            transform: "scale(1.1)",
            transition: "filter 0.3s, transform 0.3s",
          }}
          aria-hidden="true"
        />
      )}
      <img
        ref={imgRef}
        src={loaded ? src : ""}
        alt={alt}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: loaded ? 1 : 0,
          transition: "opacity 0.3s ease-in-out",
        }}
        onLoad={() => setLoaded(true)}
        onError={() => { setError(true); setLoaded(true); }}
        aria-hidden={!loaded}
      />
    </div>
  );
}

/**
 * Suspense boundary with fallback
 */
export interface SuspenseBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  onError?: (error: Error) => void;
}

export function SuspenseBoundary({ children, fallback = <GameLoadingSkeleton />, onError }: SuspenseBoundaryProps) {
  const [error, setError] = useState<Error | null>(null);

  if (error) {
    return (
      <div style={{ padding: 24, textAlign: "center", color: "#ef4444" }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
        <h3 style={{ marginBottom: 8 }}>Failed to load</h3>
        <p style={{ color: "rgba(255,255,255,0.5)", marginBottom: 16 }}>{error.message}</p>
        <button
          onClick={() => { setError(null); window.location.reload(); }}
          style={{ padding: "10px 20px", background: "linear-gradient(135deg, #22d3ee, #a78bfa)", border: "none", borderRadius: 8, color: "#0d1117", fontWeight: 600, cursor: "pointer" }}
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <React.Suspense fallback={fallback}>
      <ErrorBoundary onError={setError}>
        {children}
      </ErrorBoundary>
    </React.Suspense>
  );
}

/**
 * Error boundary for graceful degradation
 */
interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
  resetKeys?: unknown[];
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error("[ErrorBoundary] Caught error:", error, errorInfo);
    this.props.onError?.(error, errorInfo);

    // Report to error tracking service
    getGtag()?.("event", "exception", {
      description: error.message,
      fatal: false,
    });
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && this.props.resetKeys) {
      const hasResetKeyChanged = this.props.resetKeys.some((key, i) => key !== prevProps.resetKeys?.[i]);
      if (hasResetKeyChanged) {
        this.setState({ hasError: false, error: null });
      }
    }
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div style={{ padding: 24, textAlign: "center", color: "#ef4444" }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
          <h3 style={{ marginBottom: 8 }}>Something went wrong</h3>
          <p style={{ color: "rgba(255,255,255,0.5)", marginBottom: 16 }}>
            {this.state.error?.message || "An unexpected error occurred"}
          </p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            style={{ padding: "10px 20px", background: "linear-gradient(135deg, #22d3ee, #a78bfa)", border: "none", borderRadius: 8, color: "#0d1117", fontWeight: 600, cursor: "pointer" }}
          >
            Try Again
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

/**
 * Retry mechanism with exponential backoff
 */
export function useRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  baseDelay = 1000
): { execute: () => Promise<T>; loading: boolean; error: Error | null; retries: number } {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [retries, setRetries] = useState(0);

  const execute = useCallback(async () => {
    setLoading(true);
    setError(null);

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      setRetries(attempt);
      try {
        const result = await fn();
        setLoading(false);
        return result;
      } catch (err) {
        if (attempt === maxRetries) {
          setError(err instanceof Error ? err : new Error(String(err)));
          setLoading(false);
          throw err;
        }
        // Exponential backoff with jitter
        const delay = baseDelay * Math.pow(2, attempt) + Math.random() * 1000;
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    throw new Error("All retry attempts were exhausted.");
  }, [fn, maxRetries, baseDelay]);

  return { execute, loading, error, retries };
}

/**
 * Connection status monitor
 */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return online;
}

/**
 * Visibility change handler
 */
export function useVisibility(): { visible: boolean; hidden: boolean } {
  const [visible, setVisible] = useState(typeof document !== "undefined" ? !document.hidden : true);

  useEffect(() => {
    const handleVisibilityChange = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  return { visible, hidden: !visible };
}

/**
 * Accessibility Audit & WCAG 2.1 AA Compliance
 *
 * Automated accessibility checks, keyboard navigation, screen reader support,
 * color contrast validation, and focus management
 */


/**
 * Focus management utilities
 */
export function useFocusTrap(enabled: boolean = true): React.RefObject<HTMLDivElement | null> {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled || !containerRef.current) return;

    const container = containerRef.current;
    const focusableElements = container.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );

    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];

    const handleTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;

      if (e.shiftKey) {
        if (document.activeElement === firstElement) {
          e.preventDefault();
          lastElement?.focus();
        }
      } else {
        if (document.activeElement === lastElement) {
          e.preventDefault();
          firstElement?.focus();
        }
      }
    };

    container.addEventListener("keydown", handleTab);
    firstElement?.focus();

    return () => container.removeEventListener("keydown", handleTab);
  }, [enabled]);

  return containerRef;
}

/**
 * Focus restoration after modal/dialog
 */
export function useFocusRestore(): { saveFocus: () => void; restoreFocus: () => void } {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const saveFocus = useCallback(() => {
    previousFocusRef.current = document.activeElement as HTMLElement;
  }, []);

  const restoreFocus = useCallback(() => {
    if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, []);

  return { saveFocus, restoreFocus };
}

/**
 * Skip link for keyboard navigation
 */
export function SkipLink({ target = "#main-content", children = "Skip to main content" }: { target?: string; children?: string }) {
  return (
    <a
      href={target}
      style={{
        position: "absolute",
        top: "-100%",
        left: 0,
        padding: "12px 24px",
        background: "#22d3ee",
        color: "#0d1117",
        fontWeight: 700,
        zIndex: 9999,
        transition: "top 0.2s",
        textDecoration: "none",
      }}
      onFocus={(e) => {
        e.currentTarget.style.top = "0";
      }}
      onBlur={(e) => {
        e.currentTarget.style.top = "-100%";
      }}
    >
      {children}
    </a>
  );
}

/**
 * Live region for screen reader announcements
 */
export function useAnnouncer(): { announce: (message: string, priority?: "polite" | "assertive") => void } {
  const [, setKey] = useState(0);

  const announce = useCallback((message: string, priority: "polite" | "assertive" = "polite") => {
    const region = document.createElement("div");
    region.setAttribute("role", priority === "assertive" ? "alert" : "status");
    region.setAttribute("aria-live", priority);
    region.setAttribute("aria-atomic", "true");
    region.style.position = "absolute";
    region.style.left = "-9999px";
    region.textContent = message;
    document.body.appendChild(region);

    setTimeout(() => document.body.removeChild(region), 1000);
    setKey((k) => k + 1);
  }, []);

  return { announce };
}

/**
 * Keyboard navigation hooks
 */
export function useKeyboardNavigation(
  onEscape?: () => void,
  onEnter?: () => void,
  onArrowUp?: () => void,
  onArrowDown?: () => void,
  onArrowLeft?: () => void,
  onArrowRight?: () => void
) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case "Escape":
          onEscape?.();
          break;
        case "Enter":
          onEnter?.();
          break;
        case "ArrowUp":
          e.preventDefault();
          onArrowUp?.();
          break;
        case "ArrowDown":
          e.preventDefault();
          onArrowDown?.();
          break;
        case "ArrowLeft":
          e.preventDefault();
          onArrowLeft?.();
          break;
        case "ArrowRight":
          e.preventDefault();
          onArrowRight?.();
          break;
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onEscape, onEnter, onArrowUp, onArrowDown, onArrowLeft, onArrowRight]);
}

/**
 * Reduced motion detection
 */
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const HIGH_CONTRAST_QUERY = "(prefers-contrast: high)";

/** Subscribe to a CSS media query, treating it as an external store. */
function subscribeToMediaQuery(query: string, callback: () => void): () => void {
  const mediaQuery = window.matchMedia(query);
  mediaQuery.addEventListener("change", callback);
  return () => mediaQuery.removeEventListener("change", callback);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => subscribeToMediaQuery(REDUCED_MOTION_QUERY, onChange),
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false
  );
}

/**
 * High contrast detection
 */
export function useHighContrast(): boolean {
  return useSyncExternalStore(
    (onChange) => subscribeToMediaQuery(HIGH_CONTRAST_QUERY, onChange),
    () => window.matchMedia(HIGH_CONTRAST_QUERY).matches,
    () => false
  );
}

/**
 * Color contrast validation
 */
export function checkColorContrast(foreground: string, background: string): { ratio: number; aa: boolean; aaa: boolean } {
  const getLuminance = (color: string): number => {
    const rgb = hexToRgb(color);
    if (!rgb) return 0;

    const [r, g, b] = [rgb.r, rgb.g, rgb.b].map((c) => {
      const srgb = c / 255;
      return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
    });

    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  const hexToRgb = (hex: string): { r: number; g: number; b: number } | null => {
    const clean = hex.replace("#", "");
    if (clean.length === 3) {
      return {
        r: parseInt(clean[0] + clean[0], 16),
        g: parseInt(clean[1] + clean[1], 16),
        b: parseInt(clean[2] + clean[2], 16),
      };
    }
    if (clean.length === 6) {
      return {
        r: parseInt(clean.slice(0, 2), 16),
        g: parseInt(clean.slice(2, 4), 16),
        b: parseInt(clean.slice(4, 6), 16),
      };
    }
    return null;
  };

  const fgLum = getLuminance(foreground);
  const bgLum = getLuminance(background);
  const ratio = (Math.max(fgLum, bgLum) + 0.05) / (Math.min(fgLum, bgLum) + 0.05);

  return {
    ratio: Math.round(ratio * 100) / 100,
    aa: ratio >= 4.5,
    aaa: ratio >= 7,
  };
}

/**
 * Accessible color palette generator
 */
export function generateAccessiblePalette(baseColor: string): {
  primary: string;
  onPrimary: string;
  secondary: string;
  onSecondary: string;
  surface: string;
  onSurface: string;
  error: string;
  onError: string;
} {
  // This would use a proper color algorithm in production
  // Simplified version
  const isDark = checkColorContrast(baseColor, "#000000").aa;

  return {
    primary: baseColor,
    onPrimary: isDark ? "#ffffff" : "#000000",
    secondary: isDark ? "#1e1e1e" : "#f5f5f5",
    onSecondary: isDark ? "#ffffff" : "#000000",
    surface: isDark ? "#121212" : "#ffffff",
    onSurface: isDark ? "#ffffff" : "#000000",
    error: "#ef4444",
    onError: "#ffffff",
  };
}

/**
 * ARIA utilities
 */
export const aria = {
  // Generate unique IDs for aria relationships
  generateId: (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 9)}`,

  // Labelledby helper
  labelledBy: (...ids: string[]) => ids.filter(Boolean).join(" ") || undefined,

  // Describedby helper
  describedBy: (...ids: Array<string | undefined>) => ids.filter((id): id is string => Boolean(id)).join(" ") || undefined,

  // Controls helper
  controls: (...ids: string[]) => ids.filter(Boolean).join(" ") || undefined,

  // Owns helper
  owns: (...ids: string[]) => ids.filter(Boolean).join(" ") || undefined,

  // Active descendant
  activeDescendant: (id: string | undefined) => id || undefined,
};

/**
 * Screen reader only text
 */
export function SrOnly({ children }: { children: React.ReactNode }) {
  return (
    <span style={{ position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", border: 0 }}>
      {children}
    </span>
  );
}

/**
 * Accessible button with loading state
 */
export interface AccessibleButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  loadingText?: string;
  ariaBusy?: boolean;
}

export function AccessibleButton({ loading, loadingText = "Loading...", ariaBusy, children, disabled, ...props }: AccessibleButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      {...props}
      disabled={isDisabled}
      aria-busy={ariaBusy || loading}
      aria-disabled={isDisabled}
      style={{
        position: "relative",
        opacity: isDisabled ? 0.6 : 1,
        ...props.style,
      }}
    >
      {loading && (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span style={{ width: 16, height: 16, border: "2px solid currentColor", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 1s linear infinite" }} />
          <span>{loadingText}</span>
        </span>
      )}
      {!loading && children}
      <style jsx>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </button>
  );
}

/**
 * Accessible form field
 */
export interface AccessibleFieldProps {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  id?: string;
  children: React.ReactNode;
}

export function AccessibleField({ label, error, hint, required, id, children }: AccessibleFieldProps) {
  const generatedId = useId();
  const fieldId = id || `field-${generatedId}`;
  const errorId = error ? `${fieldId}-error` : undefined;
  const hintId = hint ? `${fieldId}-hint` : undefined;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <label htmlFor={fieldId} style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>
        {label}
        {required && <span style={{ color: "#ef4444", marginLeft: 4 }} aria-hidden="true">*</span>}
        <SrOnly>{required ? " (required)" : ""}</SrOnly>
      </label>
      <div
        style={{ position: "relative" }}
        role={error ? "alert" : undefined}
        aria-invalid={error ? "true" : "false"}
        aria-describedby={aria.describedBy(errorId, hintId)}
      >
        {React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
          id: fieldId,
          "aria-invalid": error ? "true" : "false",
          "aria-describedby": aria.describedBy(errorId, hintId),
          "aria-required": required,
        })}
        {error && (
          <div id={errorId} style={{ color: "#ef4444", fontSize: 12, marginTop: 4, display: "flex", alignItems: "center", gap: 4 }}>
            <span aria-hidden="true">⚠</span>
            {error}
          </div>
        )}
        {hint && !error && (
          <div id={hintId} style={{ color: "rgba(255,255,255,0.5)", fontSize: 12, marginTop: 4 }}>
            {hint}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Accessible modal/dialog
 */
export interface AccessibleModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl" | "full";
}

export function AccessibleModal({ open, onClose, title, description, children, size = "md" }: AccessibleModalProps) {
  const { saveFocus, restoreFocus } = useFocusRestore();
  const containerRef = useFocusTrap(open);

  useEffect(() => {
    if (open) {
      saveFocus();
      document.body.style.overflow = "hidden";
    } else {
      restoreFocus();
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open, saveFocus, restoreFocus]);

  useKeyboardNavigation(onClose);

  if (!open) return null;

  const sizeStyles: Record<string, React.CSSProperties> = {
    sm: { maxWidth: 400 },
    md: { maxWidth: 560 },
    lg: { maxWidth: 720 },
    xl: { maxWidth: 960 },
    full: { maxWidth: "100%", width: "100%" },
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? "modal-title" : undefined}
      aria-describedby={description ? "modal-description" : undefined}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "rgba(0,0,0,0.7)",
          animation: "fade-in 0.2s ease-out",
        }}
        onClick={onClose}
      />
      <div
        ref={containerRef}
        role="document"
        style={{
          position: "relative",
          width: "100%",
          maxHeight: "90vh",
          overflow: "auto",
          background: "#0d1117",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 16,
          boxShadow: "0 24px 48px rgba(0,0,0,0.5)",
          animation: "slide-up 0.3s ease-out",
          ...sizeStyles[size],
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 24px", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
          <h2 id="modal-title" style={{ fontSize: 18, fontWeight: 700 }}>{title}</h2>
          <button
            onClick={onClose}
            style={{
              width: 40,
              height: 40,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: 8,
              color: "rgba(255,255,255,0.7)",
              cursor: "pointer",
            }}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>
        {description && <p id="modal-description" style={{ padding: "0 24px 16px", color: "rgba(255,255,255,0.5)", fontSize: 13 }}>{description}</p>}
        <div style={{ padding: "0 24px 24px" }}>{children}</div>
      </div>
      <style jsx>{`
        @keyframes fade-in {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes slide-up {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}

/**
 * Automated accessibility audit
 */
export function runAccessibilityAudit(): Promise<{
  violations: Array<{ rule: string; impact: "critical" | "serious" | "moderate" | "minor"; nodes: number; description: string }>;
  passes: number;
  incomplete: number;
}> {
  return new Promise((resolve) => {
    // In production, use axe-core or similar
    // This is a mock implementation
    setTimeout(() => {
      resolve({
        violations: [
          { rule: "color-contrast", impact: "serious", nodes: 3, description: "Elements must have sufficient color contrast" },
          { rule: "label", impact: "critical", nodes: 2, description: "Form elements must have labels" },
          { rule: "keyboard", impact: "serious", nodes: 1, description: "All functionality must be keyboard accessible" },
        ],
        passes: 45,
        incomplete: 2,
      });
    }, 100);
  });
}

/**
 * Accessibility report component
 */
export interface AccessibilityReportProps {
  onRunAudit?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export function AccessibilityReport({ onRunAudit, className = "", style = {} }: AccessibilityReportProps) {
  const [results, setResults] = useState<{
    violations: Array<{ rule: string; impact: string; nodes: number; description: string }>;
    passes: number;
    incomplete: number;
  } | null>(null);
  const [running, setRunning] = useState(false);

  const handleAudit = async () => {
    setRunning(true);
    try {
      const audit = await runAccessibilityAudit();
      setResults(audit);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className={`accessibility-report ${className}`} style={{ padding: 16, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 12, ...style }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h3 style={{ fontSize: 16, fontWeight: 600 }}>Accessibility Audit</h3>
        <button
          onClick={onRunAudit ?? handleAudit}
          disabled={running}
          style={{
            padding: "8px 16px",
            background: running ? "rgba(255,255,255,0.05)" : "linear-gradient(135deg, #22d3ee, #a78bfa)",
            border: "none",
            borderRadius: 8,
            color: running ? "rgba(255,255,255,0.5)" : "#0d1117",
            fontWeight: 600,
            fontSize: 12,
            cursor: running ? "not-allowed" : "pointer",
          }}
        >
          {running ? "Running..." : "Run Audit"}
        </button>
      </div>

      {results && (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 16 }}>
            <div style={{ textAlign: "center", padding: 12, background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)", borderRadius: 8 }}>
              <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 24, color: "#ef4444" }}>{results.violations.filter((v) => v.impact === "critical").length}</div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Critical</div>
            </div>
            <div style={{ textAlign: "center", padding: 12, background: "rgba(249,115,22,0.1)", border: "1px solid rgba(249,115,22,0.2)", borderRadius: 8 }}>
              <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 24, color: "#f97316" }}>{results.violations.filter((v) => v.impact === "serious").length}</div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Serious</div>
            </div>
            <div style={{ textAlign: "center", padding: 12, background: "rgba(52,211,153,0.1)", border: "1px solid rgba(52,211,153,0.2)", borderRadius: 8 }}>
              <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 24, color: "#34d399" }}>{results.passes}</div>
              <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Passed</div>
            </div>
          </div>

          {results.violations.length > 0 && (
            <div style={{ maxHeight: 300, overflowY: "auto" }}>
              {results.violations.map((v, i) => (
                <div key={i} style={{ padding: 12, marginBottom: 8, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 8, borderLeft: `4px solid ${v.impact === "critical" ? "#ef4444" : v.impact === "serious" ? "#f97316" : "#f5c24b"}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontWeight: 600, fontSize: 12 }}>{v.rule}</span>
                    <span style={{ fontSize: 10, fontWeight: 600, padding: "2px 6px", borderRadius: 4, background: v.impact === "critical" ? "rgba(239,68,68,0.2)" : v.impact === "serious" ? "rgba(249,115,22,0.2)" : "rgba(245,194,75,0.2)", color: v.impact === "critical" ? "#ef4444" : v.impact === "serious" ? "#f97316" : "#f5c24b", textTransform: "uppercase" }}>
                      {v.impact}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "rgba(255,255,255,0.8)" }}>{v.description}</div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>Affected nodes: {v.nodes}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Cross-browser Testing Utilities
 *
 * Browser detection, feature detection, polyfill loading,
 * compatibility shims, and automated testing helpers
 */


/**
 * Browser detection
 */
export interface BrowserInfo {
  name: string;
  version: string;
  engine: string;
  os: string;
  mobile: boolean;
  tablet: boolean;
  desktop: boolean;
  touch: boolean;
}

export function getBrowserInfo(): BrowserInfo {
  if (typeof navigator === "undefined") {
    return { name: "unknown", version: "0", engine: "unknown", os: "unknown", mobile: false, tablet: false, desktop: true, touch: false };
  }

  const ua = navigator.userAgent;
  let name = "unknown";
  let version = "0";
  let engine = "unknown";

  // Browser detection
  if (ua.includes("Edg/")) {
    name = "Edge";
    version = ua.split("Edg/")[1].split(".")[0];
    engine = "Blink";
  } else if (ua.includes("Chrome") && !ua.includes("Chromium")) {
    name = "Chrome";
    version = ua.split("Chrome/")[1].split(".")[0];
    engine = "Blink";
  } else if (ua.includes("Firefox")) {
    name = "Firefox";
    version = ua.split("Firefox/")[1].split(".")[0];
    engine = "Gecko";
  } else if (ua.includes("Safari") && !ua.includes("Chrome")) {
    name = "Safari";
    version = ua.split("Version/")[1]?.split(".")[0] || "0";
    engine = "WebKit";
  } else if (ua.includes("MSIE") || ua.includes("Trident")) {
    name = "IE";
    version = ua.split("MSIE ")[1]?.split(".")[0] || ua.split("rv:")[1]?.split(".")[0] || "0";
    engine = "Trident";
  }

  // OS detection
  let os = "unknown";
  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Mac OS X")) os = "macOS";
  else if (ua.includes("Linux")) os = "Linux";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("iOS") || ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";

  // Device type
  const mobile = /Mobi|Android/i.test(ua);
  const tablet = /iPad|Tablet/i.test(ua);
  const desktop = !mobile && !tablet;

  // Touch support
  const touch = "ontouchstart" in window || navigator.maxTouchPoints > 0;

  return { name, version, engine, os, mobile, tablet, desktop, touch };
}

/**
 * Feature detection
 */
export interface FeatureSupport {
  webgl: boolean;
  webgl2: boolean;
  webassembly: boolean;
  serviceWorker: boolean;
  pushNotifications: boolean;
  backgroundSync: boolean;
  paymentRequest: boolean;
  credentialManagement: boolean;
  webAuthn: boolean;
  fileSystemAccess: boolean;
  clipboard: boolean;
  share: boolean;
  contactPicker: boolean;
  idleDetection: boolean;
  deviceOrientation: boolean;
  geolocation: boolean;
  vibration: boolean;
  battery: boolean;
  networkInformation: boolean;
  memory: boolean;
  performanceObserver: boolean;
  intersectionObserver: boolean;
  resizeObserver: boolean;
  mutationObserver: boolean;
  cssGrid: boolean;
  cssFlexbox: boolean;
  cssCustomProperties: boolean;
  cssContainerQueries: boolean;
  cssSubgrid: boolean;
  cssNesting: boolean;
  jsBigInt: boolean;
  jsOptionalChaining: boolean;
  jsNullishCoalescing: boolean;
  jsDynamicImport: boolean;
  jsTopLevelAwait: boolean;
  jsPrivateFields: boolean;
  jsLogicalAssignment: boolean;
}

export function detectFeatures(): FeatureSupport {
  if (typeof window === "undefined") {
    return Object.keys({} as FeatureSupport).reduce((acc, key) => ({ ...acc, [key]: false }), {} as FeatureSupport);
  }

  const canvas = document.createElement("canvas");

  return {
    webgl: !!canvas.getContext("webgl"),
    webgl2: !!canvas.getContext("webgl2"),
    webassembly: typeof WebAssembly === "object",
    serviceWorker: "serviceWorker" in navigator,
    pushNotifications: "PushManager" in window,
    backgroundSync: "serviceWorker" in navigator && "SyncManager" in window,
    paymentRequest: "PaymentRequest" in window,
    credentialManagement: "credentials" in navigator,
    webAuthn: "PublicKeyCredential" in window,
    fileSystemAccess: "showOpenFilePicker" in window,
    clipboard: "clipboard" in navigator,
    share: "share" in navigator,
    contactPicker: "contacts" in navigator,
    idleDetection: "IdleDetector" in window,
    deviceOrientation: "DeviceOrientationEvent" in window,
    geolocation: "geolocation" in navigator,
    vibration: "vibrate" in navigator,
    battery: "getBattery" in navigator,
    networkInformation: "connection" in navigator,
    memory: getPerformanceMemory() !== undefined,
    performanceObserver: "PerformanceObserver" in window,
    intersectionObserver: "IntersectionObserver" in window,
    resizeObserver: "ResizeObserver" in window,
    mutationObserver: "MutationObserver" in window,
    cssGrid: CSS.supports("display", "grid"),
    cssFlexbox: CSS.supports("display", "flex"),
    cssCustomProperties: CSS.supports("color", "var(--test)"),
    cssContainerQueries: CSS.supports("container-type", "inline-size"),
    cssSubgrid: CSS.supports("grid-template-columns", "subgrid"),
    cssNesting: CSS.supports("selector", "& .child"),
    jsBigInt: typeof BigInt === "function",
    jsOptionalChaining: true, // Syntax feature, assume true in modern browsers
    jsNullishCoalescing: true,
    jsDynamicImport: true,
    jsTopLevelAwait: true,
    jsPrivateFields: true,
    jsLogicalAssignment: true,
  };
}

/**
 * Polyfill loader
 */
export async function loadPolyfills(features: Partial<FeatureSupport>): Promise<void> {
  const polyfills: Array<{ condition: boolean; url: string }> = [];

  if (!features.webassembly) {
    polyfills.push({ condition: true, url: "https://cdn.jsdelivr.net/npm/wasm-polyfill@1.0.0/dist/wasm-polyfill.min.js" });
  }

  if (!features.intersectionObserver) {
    polyfills.push({ condition: true, url: "https://cdn.jsdelivr.net/npm/intersection-observer@0.12.2/intersection-observer.min.js" });
  }

  if (!features.resizeObserver) {
    polyfills.push({ condition: true, url: "https://cdn.jsdelivr.net/npm/@juggle/resize-observer@3.4.0/dist/resize-observer.min.js" });
  }

  if (!features.performanceObserver) {
    polyfills.push({ condition: true, url: "https://cdn.jsdelivr.net/npm/performance-observer@1.0.0/performance-observer.min.js" });
  }

  // Load polyfills
  await Promise.all(
    polyfills.map(({ url }) =>
      new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = url;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`Failed to load polyfill: ${url}`));
        document.head.appendChild(script);
      })
    )
  );
}

/**
 * CSS feature detection and fallbacks
 */
export function applyCSSFallbacks(): void {
  if (typeof document === "undefined") return;

  const style = document.createElement("style");
  const supports = CSS.supports.bind(CSS);

  // Grid fallback
  if (!CSS.supports("display", "grid")) {
    document.documentElement.classList.add("no-grid");
  }

  // Flexbox fallback
  if (!CSS.supports("display", "flex")) {
    document.documentElement.classList.add("no-flexbox");
  }

  // Custom properties fallback
  if (!CSS.supports("color", "var(--test)")) {
    document.documentElement.classList.add("no-custom-properties");
  }

  // Container queries fallback
  if (!CSS.supports("container-type", "inline-size")) {
    document.documentElement.classList.add("no-container-queries");
  }

  // Subgrid fallback
  if (!CSS.supports("grid-template-columns", "subgrid")) {
    document.documentElement.classList.add("no-subgrid");
  }

  // Nesting fallback
  if (!CSS.supports("selector", "& .child")) {
    document.documentElement.classList.add("no-nesting");
  }
}

/**
 * React hook for browser capabilities
 */
export function useBrowserCapabilities() {
  const [browser, setBrowser] = useState<BrowserInfo | null>(null);
  const [features, setFeatures] = useState<FeatureSupport | null>(null);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    const browserInfo = getBrowserInfo();
    const featureSupport = detectFeatures();

    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser feature probes are only available client-side and would mismatch SSR.
    setBrowser(browserInfo);
    setFeatures(featureSupport);

    // Check minimum requirements
    const minRequirements = {
      webgl: true,
      webassembly: true,
      performanceObserver: true,
      intersectionObserver: true,
      cssGrid: true,
      cssFlexbox: true,
      cssCustomProperties: true,
    };

    const meetsRequirements = Object.entries(minRequirements).every(
      ([key, required]) => !required || featureSupport[key as keyof FeatureSupport]
    );

    setSupported(meetsRequirements);

    // Apply CSS fallbacks
    applyCSSFallbacks();
  }, []);

  return { browser, features, supported };
}

/**
 * Automated cross-browser test runner
 */
export interface TestResult {
  name: string;
  passed: boolean;
  duration: number;
  error?: string;
  browser: string;
  timestamp: number;
}

export interface TestSuite {
  name: string;
  tests: Array<{ name: string; run: () => Promise<void> }>;
}

export class CrossBrowserTestRunner {
  private results: TestResult[] = [];
  private subscribers = new Set<(results: TestResult[]) => void>();

  async runSuite(suite: TestSuite, browserInfo: BrowserInfo): Promise<TestResult[]> {
    const suiteResults: TestResult[] = [];

    for (const test of suite.tests) {
      const start = performance.now();
      try {
        await test.run();
        suiteResults.push({
          name: test.name,
          passed: true,
          duration: performance.now() - start,
          browser: browserInfo.name,
          timestamp: Date.now(),
        });
      } catch (error) {
        suiteResults.push({
          name: test.name,
          passed: false,
          duration: performance.now() - start,
          error: error instanceof Error ? error.message : String(error),
          browser: browserInfo.name,
          timestamp: Date.now(),
        });
      }
    }

    this.results.push(...suiteResults);
    this.notifySubscribers();

    return suiteResults;
  }

  async runAll(suites: TestSuite[]): Promise<TestResult[]> {
    const browserInfo = getBrowserInfo();
    const allResults: TestResult[] = [];

    for (const suite of suites) {
      const results = await this.runSuite(suite, browserInfo);
      allResults.push(...results);
    }

    return allResults;
  }

  getResults(): TestResult[] {
    return [...this.results];
  }

  subscribe(callback: (results: TestResult[]) => void): () => void {
    this.subscribers.add(callback);
    callback(this.results);
    return () => this.subscribers.delete(callback);
  }

  private notifySubscribers(): void {
    this.subscribers.forEach((cb) => cb(this.results));
  }

  clear(): void {
    this.results = [];
    this.notifySubscribers();
  }
}

export const testRunner = new CrossBrowserTestRunner();

/**
 * Predefined test suites
 */
export const testSuites = {
  core: {
    name: "Core Functionality",
    tests: [
      {
        name: "WebGL Context Creation",
        async run() {
          const canvas = document.createElement("canvas");
          const gl = canvas.getContext("webgl");
          if (!gl) throw new Error("WebGL not supported");
        },
      },
      {
        name: "WebAssembly Module Loading",
        async run() {
          if (typeof WebAssembly === "undefined") throw new Error("WebAssembly not supported");
          const wasmModule = await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
          if (!wasmModule) throw new Error("WASM compilation failed");
        },
      },
      {
        name: "Performance Observer",
        async run() {
          if (!("PerformanceObserver" in window)) throw new Error("PerformanceObserver not supported");
          await new Promise((resolve) => {
            const obs = new PerformanceObserver(resolve);
            obs.observe({ type: "navigation", buffered: true });
          });
        },
      },
      {
        name: "Intersection Observer",
        async run() {
          if (!("IntersectionObserver" in window)) throw new Error("IntersectionObserver not supported");
          await new Promise((resolve) => {
            const obs = new IntersectionObserver(resolve);
            obs.observe(document.body);
            obs.disconnect();
          });
        },
      },
      {
        name: "CSS Grid Support",
        async run() {
          if (!CSS.supports("display", "grid")) throw new Error("CSS Grid not supported");
        },
      },
      {
        name: "CSS Custom Properties",
        async run() {
          if (!CSS.supports("color", "var(--test)")) throw new Error("CSS Custom Properties not supported");
        },
      },
      {
        name: "Service Worker",
        async run() {
          if (!("serviceWorker" in navigator)) throw new Error("Service Worker not supported");
        },
      },
      {
        name: "LocalStorage",
        async run() {
          try {
            localStorage.setItem("test", "test");
            localStorage.removeItem("test");
          } catch {
            throw new Error("LocalStorage not available");
          }
        },
      },
      {
        name: "IndexedDB",
        async run() {
          if (!("indexedDB" in window)) throw new Error("IndexedDB not supported");
        },
      },
      {
        name: "Fetch API",
        async run() {
          if (!("fetch" in window)) throw new Error("Fetch API not supported");
        },
      },
    ],
  },

  graphics: {
    name: "Graphics & Animation",
    tests: [
      {
        name: "Canvas 2D Context",
        async run() {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas 2D not supported");
        },
      },
      {
        name: "WebGL 2",
        async run() {
          const canvas = document.createElement("canvas");
          const gl = canvas.getContext("webgl2");
          if (!gl) throw new Error("WebGL 2 not supported");
        },
      },
      {
        name: "requestAnimationFrame",
        async run() {
          await new Promise((resolve) => requestAnimationFrame(resolve));
        },
      },
      {
        name: "CSS Animations",
        async run() {
          if (!CSS.supports("animation-name", "test")) throw new Error("CSS Animations not supported");
        },
      },
      {
        name: "CSS Transforms 3D",
        async run() {
          if (!CSS.supports("transform", "translate3d(0,0,0)")) throw new Error("3D Transforms not supported");
        },
      },
    ],
  },

  audio: {
    name: "Audio",
    tests: [
      {
        name: "Web Audio API",
        async run() {
          if (!("AudioContext" in window) && !("webkitAudioContext" in window)) {
            throw new Error("Web Audio API not supported");
          }
        },
      },
      {
        name: "HTML5 Audio",
        async run() {
          const audio = new Audio();
          if (!audio.canPlayType) throw new Error("HTML5 Audio not supported");
        },
      },
    ],
  },

  input: {
    name: "Input & Touch",
    tests: [
      {
        name: "Touch Events",
        async run() {
          if (!("ontouchstart" in window)) throw new Error("Touch events not supported");
        },
      },
      {
        name: "Pointer Events",
        async run() {
          if (!("PointerEvent" in window)) throw new Error("Pointer Events not supported");
        },
      },
      {
        name: "Gamepad API",
        async run() {
          if (!("getGamepads" in navigator)) throw new Error("Gamepad API not supported");
        },
      },
      {
        name: "Vibration API",
        async run() {
          if (!("vibrate" in navigator)) throw new Error("Vibration API not supported");
        },
      },
    ],
  },

  storage: {
    name: "Storage & Offline",
    tests: [
      {
        name: "LocalStorage",
        async run() {
          try {
            localStorage.setItem("test", "test");
            localStorage.removeItem("test");
          } catch {
            throw new Error("LocalStorage not available");
          }
        },
      },
      {
        name: "SessionStorage",
        async run() {
          try {
            sessionStorage.setItem("test", "test");
            sessionStorage.removeItem("test");
          } catch {
            throw new Error("SessionStorage not available");
          }
        },
      },
      {
        name: "IndexedDB",
        async run() {
          if (!("indexedDB" in window)) throw new Error("IndexedDB not supported");
        },
      },
      {
        name: "Cache API",
        async run() {
          if (!("caches" in window)) throw new Error("Cache API not supported");
        },
      },
      {
        name: "Service Worker",
        async run() {
          if (!("serviceWorker" in navigator)) throw new Error("Service Worker not supported");
        },
      },
    ],
  },
};

/**
 * React hook for running cross-browser tests
 */
export function useCrossBrowserTests() {
  const [results, setResults] = useState<TestResult[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);

  const runTests = useCallback(async (suiteNames: string[] = ["core", "graphics", "audio", "input", "storage"]) => {
    setRunning(true);
    setProgress(0);
    setResults([]);

    const selectedSuites = suiteNames
      .map((name) => testSuites[name as keyof typeof testSuites])
      .filter((suite): suite is TestSuite => Boolean(suite));
    const totalTests = selectedSuites.reduce((sum, s) => sum + s.tests.length, 0);
    let completed = 0;

    for (const suite of selectedSuites) {
      const suiteResults = await testRunner.runSuite(suite, getBrowserInfo());
      completed += suite.tests.length;
      setProgress((completed / totalTests) * 100);
    }

    setResults(testRunner.getResults());
    setRunning(false);
  }, []);

  const clearResults = useCallback(() => {
    testRunner.clear();
    setResults([]);
  }, []);

  return { results, running, progress, runTests, clearResults };
}

/**
 * Browser compatibility report
 */
export interface CompatibilityReportProps {
  className?: string;
  style?: React.CSSProperties;
}

export function CompatibilityReport({ className = "", style = {} }: CompatibilityReportProps) {
  const { browser, features, supported } = useBrowserCapabilities();
  const { results, running, progress, runTests, clearResults } = useCrossBrowserTests();

  const passedTests = results.filter((r) => r.passed).length;
  const failedTests = results.filter((r) => !r.passed).length;

  return (
    <div className={`compatibility-report ${className}`} style={{ padding: 16, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 12, ...style }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 600 }}>Browser Compatibility</h3>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>
            {browser?.name} {browser?.version} on {browser?.os} ({browser?.engine})
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span
            style={{
              padding: "4px 12px",
              borderRadius: 20,
              fontSize: 11,
              fontWeight: 600,
              background: supported ? "rgba(52,211,153,0.2)" : "rgba(239,68,68,0.2)",
              color: supported ? "#34d399" : "#ef4444",
            }}
          >
            {supported ? "Supported" : "Unsupported"}
          </span>
        </div>
      </div>

      {/* Feature Support Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200, 1fr))", gap: 8, marginBottom: 16 }}>
        {features && Object.entries(features).map(([feature, supported]) => (
          <div
            key={feature}
            style={{
              padding: "8px 12px",
              background: supported ? "rgba(52,211,153,0.1)" : "rgba(239,68,68,0.1)",
              border: `1px solid ${supported ? "rgba(52,211,153,0.2)" : "rgba(239,68,68,0.2)"}`,
              borderRadius: 8,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: supported ? "#34d399" : "#ef4444" }} />
            <span style={{ fontSize: 12, fontWeight: 500, color: supported ? "#34d399" : "#ef4444" }}>
              {feature.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}
            </span>
          </div>
        ))}
      </div>

      {/* Test Results */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h4 style={{ fontSize: 14, fontWeight: 600 }}>Automated Tests</h4>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={() => runTests(["core", "graphics", "audio", "input", "storage"])}
              disabled={running}
              style={{
                padding: "8px 16px",
                background: running ? "rgba(255,255,255,0.05)" : "linear-gradient(135deg, #22d3ee, #a78bfa)",
                border: "none",
                borderRadius: 8,
                color: running ? "rgba(255,255,255,0.5)" : "#0d1117",
                fontWeight: 600,
                fontSize: 12,
                cursor: running ? "not-allowed" : "pointer",
              }}
            >
              {running ? `Running... ${Math.round(progress)}%` : "Run Tests"}
            </button>
            <button onClick={clearResults} style={{ padding: "8px 16px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "rgba(255,255,255,0.7)", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
              Clear
            </button>
          </div>
        </div>

        {running && (
          <div style={{ marginBottom: 12, height: 4, background: "rgba(255,255,255,0.1)", borderRadius: 2, overflow: "hidden" }}>
            <div style={{ width: `${progress}%`, height: "100%", background: "linear-gradient(90deg, #22d3ee, #a78bfa)", borderRadius: 2, transition: "width 0.3s" }} />
          </div>
        )}

        {results.length > 0 && (
          <div style={{ maxHeight: 300, overflowY: "auto" }}>
            {results.map((r, i) => (
              <div
                key={i}
                style={{
                  padding: 12,
                  marginBottom: 8,
                  background: r.passed ? "rgba(52,211,153,0.1)" : "rgba(239,68,68,0.1)",
                  border: `1px solid ${r.passed ? "rgba(52,211,153,0.2)" : "rgba(239,68,68,0.2)"}`,
                  borderRadius: 8,
                  borderLeft: `4px solid ${r.passed ? "#34d399" : "#ef4444"}`,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <span style={{ fontWeight: 600, fontSize: 12 }}>{r.name}</span>
                  <span
                    style={{
                      padding: "2px 8px",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 600,
                      background: r.passed ? "rgba(52,211,153,0.2)" : "rgba(239,68,68,0.2)",
                      color: r.passed ? "#34d399" : "#ef4444",
                    }}
                  >
                    {r.passed ? "PASS" : "FAIL"}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", display: "flex", gap: 16 }}>
                  <span>Duration: {r.duration.toFixed(2)}ms</span>
                  <span>Browser: {r.browser}</span>
                </div>
                {r.error && (
                  <div style={{ marginTop: 8, fontSize: 11, color: "#ef4444", fontFamily: "monospace" }}>
                    {r.error}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: 16, padding: 12, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 8, display: "flex", justifyContent: "space-between" }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 24, color: "#34d399" }}>{passedTests}</div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Passed</div>
          </div>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 24, color: "#ef4444" }}>{failedTests}</div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Failed</div>
          </div>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 24, color: "#f5c24b" }}>{results.length}</div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Total</div>
          </div>
        </div>
      </div>
    </div>
  );
}
