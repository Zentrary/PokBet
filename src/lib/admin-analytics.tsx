"use client";

/**
 * Admin Analytics & Monitoring
 *
 * Real-time game monitor, RTP certification dashboard, player session replay,
 * fraud detection alerts
 */

import { useEffect, useRef, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { realtimeClient, RealtimeEvent } from "@/lib/realtime";
import { fmt } from "@/lib/utils";
import { useAuth } from "@/components/providers";

/**
 * Real-time Game Monitor
 */
export interface GameMonitorMetrics {
  gameId: string;
  gameName: string;
  activePlayers: number;
  roundsPerMinute: number;
  totalWagered: number;
  totalPaidOut: number;
  currentRtp: number;
  targetRtp: number;
  rtpDeviation: number;
  bigWins: number;
  errors: number;
  avgRoundTime: number;
  status: "healthy" | "warning" | "critical" | "offline";
  lastUpdate: number;
}

export interface GameAlert {
  id: string;
  gameId: string;
  gameName: string;
  type: "rtp_deviation" | "low_activity" | "high_errors" | "big_win" | "jackpot_hit" | "balance_anomaly" | "fraud_suspected";
  severity: "info" | "warning" | "critical";
  message: string;
  value: number;
  threshold: number;
  timestamp: number;
  acknowledged: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: number;
}

class GameMonitorManager {
  private metrics = new Map<string, GameMonitorMetrics>();
  private alerts: GameAlert[] = [];
  private subscribers = new Set<(metrics: GameMonitorMetrics[]) => void>();
  private alertSubscribers = new Set<(alerts: GameAlert[]) => void>();
  private unsubscribeRealtime: (() => void) | null = null;
  private updateInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.setupRealtime();
    this.startPeriodicUpdates();
  }

  private setupRealtime(): void {
    this.unsubscribeRealtime = realtimeClient.onAny((event: RealtimeEvent) => {
      this.processEvent(event);
    });
  }

  private processEvent(event: RealtimeEvent): void {
    switch (event.type) {
      case "big_win":
        this.handleBigWin(event.payload);
        break;
      case "balance_update":
        this.handleBalanceUpdate(event.payload);
        break;
      case "game_state":
        this.handleGameState(event.payload);
        break;
    }
  }

  private handleBigWin(payload: any): void {
    const { gameId, gameName, userId, username, stake, payout, multiplier } = payload;

    // Create alert for big win
    this.addAlert({
      gameId,
      gameName,
      type: multiplier >= 1000 ? "jackpot_hit" : "big_win",
      severity: multiplier >= 1000 ? "critical" : "info",
      message: `${username} won ${fmt(payout)} (×${multiplier.toFixed(2)}) on ${gameName}`,
      value: multiplier,
      threshold: 100,
    });

    // Update metrics
    const metrics = this.metrics.get(gameId);
    if (metrics) {
      metrics.bigWins += 1;
      metrics.totalPaidOut += payout;
      metrics.totalWagered += stake;
      metrics.currentRtp = metrics.totalWagered > 0 ? metrics.totalPaidOut / metrics.totalWagered : 0;
      metrics.rtpDeviation = ((metrics.currentRtp - metrics.targetRtp) / metrics.targetRtp) * 100;
      metrics.lastUpdate = Date.now();
      this.notifySubscribers();
    }
  }

  private handleBalanceUpdate(payload: any): void {
    // Track balance changes for anomaly detection
  }

  private handleGameState(payload: any): void {
    // Update game state metrics
  }

  private startPeriodicUpdates(): void {
    this.updateInterval = setInterval(() => {
      this.updateMetrics();
      this.checkThresholds();
    }, 10000); // Every 10 seconds
  }

  private async updateMetrics(): Promise<void> {
    // In production, fetch from Supabase
    // For now, simulate metrics
    const gameIds = ["crash", "mines", "plinko", "dice", "wheel", "roulette", "blackjack", "baccarat", "aztec-gold", "solara", "naga-fortune"];

    for (const gameId of gameIds) {
      const existing = this.metrics.get(gameId);
      const roundsPerMinute = Math.floor(Math.random() * 50) + 10;
      const wagered = Math.floor(Math.random() * 100000) + 10000;
      const paidOut = wagered * (0.93 + Math.random() * 0.05);
      const targetRtp = 0.96;
      const currentRtp = paidOut / wagered;

      this.metrics.set(gameId, {
        gameId,
        gameName: this.getGameName(gameId),
        activePlayers: Math.floor(Math.random() * 100) + 5,
        roundsPerMinute,
        totalWagered: existing ? existing.totalWagered + wagered : wagered,
        totalPaidOut: existing ? existing.totalPaidOut + paidOut : paidOut,
        currentRtp,
        targetRtp,
        rtpDeviation: ((currentRtp - targetRtp) / targetRtp) * 100,
        bigWins: existing ? existing.bigWins + Math.floor(Math.random() * 3) : Math.floor(Math.random() * 3),
        errors: Math.floor(Math.random() * 2),
        avgRoundTime: 2000 + Math.random() * 3000,
        status: this.calculateStatus(currentRtp, targetRtp, Math.floor(Math.random() * 2)),
        lastUpdate: Date.now(),
      });
    }

    this.notifySubscribers();
  }

  private calculateStatus(currentRtp: number, targetRtp: number, errors: number): GameMonitorMetrics["status"] {
    const deviation = Math.abs((currentRtp - targetRtp) / targetRtp) * 100;
    if (deviation > 5 || errors > 5) return "critical";
    if (deviation > 2 || errors > 2) return "warning";
    return "healthy";
  }

  private checkThresholds(): void {
    this.metrics.forEach((metrics) => {
      // RTP deviation alert
      if (Math.abs(metrics.rtpDeviation) > 3) {
        this.addAlert({
          gameId: metrics.gameId,
          gameName: metrics.gameName,
          type: "rtp_deviation",
          severity: Math.abs(metrics.rtpDeviation) > 5 ? "critical" : "warning",
          message: `${metrics.gameName} RTP deviation: ${metrics.rtpDeviation.toFixed(2)}% (target: ${(metrics.targetRtp * 100).toFixed(2)}%)`,
          value: metrics.rtpDeviation,
          threshold: 3,
        });
      }

      // Low activity alert
      if (metrics.roundsPerMinute < 5) {
        this.addAlert({
          gameId: metrics.gameId,
          gameName: metrics.gameName,
          type: "low_activity",
          severity: "warning",
          message: `${metrics.gameName} low activity: ${metrics.roundsPerMinute} rounds/min`,
          value: metrics.roundsPerMinute,
          threshold: 5,
        });
      }

      // High errors alert
      if (metrics.errors > 10) {
        this.addAlert({
          gameId: metrics.gameId,
          gameName: metrics.gameName,
          type: "high_errors",
          severity: "critical",
          message: `${metrics.gameName} high error rate: ${metrics.errors} errors`,
          value: metrics.errors,
          threshold: 10,
        });
      }
    });
  }

  private addAlert(alert: Omit<GameAlert, "id" | "timestamp" | "acknowledged">): void {
    const newAlert: GameAlert = {
      ...alert,
      id: `alert_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      timestamp: Date.now(),
      acknowledged: false,
    };

    this.alerts.unshift(newAlert);
    if (this.alerts.length > 500) this.alerts = this.alerts.slice(0, 500);

    this.notifyAlertSubscribers();
  }

  private notifySubscribers(): void {
    this.subscribers.forEach((cb) => cb(Array.from(this.metrics.values())));
  }

  private notifyAlertSubscribers(): void {
    this.alertSubscribers.forEach((cb) => cb([...this.alerts]));
  }

  private getGameName(gameId: string): string {
    const names: Record<string, string> = {
      crash: "Crash",
      mines: "Mines",
      plinko: "Plinko",
      dice: "Dice",
      wheel: "Wheel",
      roulette: "Roulette",
      blackjack: "Blackjack",
      baccarat: "Baccarat",
      "aztec-gold": "Aztec Gold",
      solara: "Solara",
      "naga-fortune": "Naga Fortune",
    };
    return names[gameId] || gameId;
  }

  getMetrics(): GameMonitorMetrics[] {
    return Array.from(this.metrics.values());
  }

  getAlerts(): GameAlert[] {
    return [...this.alerts];
  }

  subscribe(callback: (metrics: GameMonitorMetrics[]) => void): () => void {
    this.subscribers.add(callback);
    callback(Array.from(this.metrics.values()));
    return () => this.subscribers.delete(callback);
  }

  subscribeAlerts(callback: (alerts: GameAlert[]) => void): () => void {
    this.alertSubscribers.add(callback);
    callback([...this.alerts]);
    return () => this.alertSubscribers.delete(callback);
  }

  acknowledgeAlert(alertId: string, userId: string): void {
    const alert = this.alerts.find((a) => a.id === alertId);
    if (alert) {
      alert.acknowledged = true;
      alert.acknowledgedBy = userId;
      alert.acknowledgedAt = Date.now();
      this.notifyAlertSubscribers();
    }
  }

  destroy(): void {
    this.unsubscribeRealtime?.();
    if (this.updateInterval) clearInterval(this.updateInterval);
    this.subscribers.clear();
    this.alertSubscribers.clear();
    this.metrics.clear();
    this.alerts = [];
  }
}

export const gameMonitorManager = new GameMonitorManager();

/**
 * React hook for game monitor
 */
export function useGameMonitor() {
  const [metrics, setMetrics] = useState<GameMonitorMetrics[]>([]);
  const [alerts, setAlerts] = useState<GameAlert[]>([]);

  useEffect(() => {
    const unsubscribeMetrics = gameMonitorManager.subscribe(setMetrics);
    const unsubscribeAlerts = gameMonitorManager.subscribeAlerts(setAlerts);
    return () => { unsubscribeMetrics(); unsubscribeAlerts(); };
  }, []);

  return { metrics, alerts, acknowledgeAlert: gameMonitorManager.acknowledgeAlert.bind(gameMonitorManager) };
}

/**
 * Game Monitor Dashboard Component
 */
export interface GameMonitorDashboardProps {
  className?: string;
  style?: React.CSSProperties;
}

export function GameMonitorDashboard({ className = "", style = {} }: GameMonitorDashboardProps) {
  const { metrics, alerts, acknowledgeAlert } = useGameMonitor();
  const { profile } = useAuth();
  const [filter, setFilter] = useState<"all" | "warning" | "critical">("all");

  const filteredAlerts = alerts.filter((a) => filter === "all" || a.severity === filter);

  const statusColors: Record<GameMonitorMetrics["status"], string> = {
    healthy: "#34d399",
    warning: "#f5c24b",
    critical: "#ef4444",
    offline: "#6b7280",
  };

  return (
    <div className={`game-monitor-dashboard ${className}`} style={{ display: "flex", flexDirection: "column", gap: 16, ...style }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ fontSize: 20, fontWeight: 700 }}>Game Monitor</h2>
        <div style={{ display: "flex", gap: 8 }}>
          {["all", "warning", "critical"].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f as any)}
              style={{
                padding: "6px 12px",
                background: filter === f ? "rgba(34,211,238,0.2)" : "rgba(255,255,255,0.05)",
                border: `1px solid ${filter === f ? "rgba(34,211,238,0.5)" : "rgba(255,255,255,0.1)"}`,
                borderRadius: 6,
                color: filter === f ? "#22d3ee" : "rgba(255,255,255,0.7)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)} ({filteredAlerts.length})
            </button>
          ))}
        </div>
      </div>

      {/* Metrics Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300, 1fr))", gap: 12 }}>
        {metrics.map((m) => (
          <div
            key={m.gameId}
            style={{
              padding: 16,
              background: "rgba(255,255,255,0.02)",
              border: `1px solid ${statusColors[m.status]}44`,
              borderRadius: 12,
              borderLeft: `4px solid ${statusColors[m.status]}`,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ fontSize: 14, fontWeight: 600 }}>{m.gameName}</h3>
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 600,
                  background: statusColors[m.status] + "22",
                  color: statusColors[m.status],
                  textTransform: "uppercase",
                }}
              >
                {m.status}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 12 }}>
              <div>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#22d3ee" }}>{m.activePlayers}</div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Active Players</div>
              </div>
              <div>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: "#f5c24b" }}>{m.roundsPerMinute}</div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Rounds/Min</div>
              </div>
              <div>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: m.rtpDeviation > 0 ? "#34d399" : "#ef4444" }}>
                  {(m.currentRtp * 100).toFixed(2)}%
                </div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Current RTP</div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 14, color: "#f5c24b" }}>{fmt(m.totalWagered)}</div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Wagered</div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 14, color: "#34d399" }}>{fmt(m.totalPaidOut)}</div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Paid Out</div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 14, color: m.bigWins > 0 ? "#f472b6" : "rgba(255,255,255,0.5)" }}>{m.bigWins}</div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Big Wins</div>
              </div>
            </div>

            <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,0.05)", display: "flex", justifyContent: "space-between", fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
              <span>Deviation: <span style={{ color: m.rtpDeviation > 0 ? "#34d399" : "#ef4444", fontWeight: 600 }}>{m.rtpDeviation.toFixed(2)}%</span></span>
              <span>Errors: <span style={{ color: m.errors > 0 ? "#ef4444" : "rgba(255,255,255,0.5)", fontWeight: 600 }}>{m.errors}</span></span>
              <span>Avg Time: <span style={{ fontWeight: 600 }}>{(m.avgRoundTime / 1000).toFixed(1)}s</span></span>
            </div>
          </div>
        ))}
      </div>

      {/* Alerts Panel */}
      <div style={{ padding: 16, background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600 }}>Recent Alerts ({filteredAlerts.length})</h3>
          <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>Auto-refresh: 10s</span>
        </div>

        {filteredAlerts.length === 0 ? (
          <div style={{ textAlign: "center", padding: 20, color: "rgba(255,255,255,0.4)" }}>No alerts</div>
        ) : (
          <div style={{ maxHeight: 300, overflowY: "auto" }}>
            {filteredAlerts.slice(0, 20).map((alert) => (
              <div
                key={alert.id}
                style={{
                  display: "flex",
                  gap: 12,
                  padding: 12,
                  background: alert.acknowledged ? "rgba(255,255,255,0.01)" : "rgba(255,255,255,0.02)",
                  border: `1px solid ${alert.severity === "critical" ? "rgba(239,68,68,0.3)" : alert.severity === "warning" ? "rgba(245,194,75,0.2)" : "rgba(255,255,255,0.05)"}`,
                  borderRadius: 8,
                  marginBottom: 8,
                  opacity: alert.acknowledged ? 0.6 : 1,
                }}
              >
                <div style={{ width: 8, height: 8, borderRadius: "50%", marginTop: 6, background: alert.severity === "critical" ? "#ef4444" : alert.severity === "warning" ? "#f5c24b" : "#22d3ee" }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                    <span style={{ fontWeight: 600, fontSize: 12 }}>{alert.gameName}</span>
                    <span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)" }}>{new Date(alert.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <div style={{ fontSize: 12, color: "rgba(255,255,255,0.8)", marginBottom: 4 }}>{alert.message}</div>
                  <div style={{ display: "flex", gap: 8, fontSize: 10, color: "rgba(255,255,255,0.5)" }}>
                    <span>Type: {alert.type}</span>
                    <span>Value: {alert.value.toFixed(2)}</span>
                    <span>Threshold: {alert.threshold}</span>
                    {!alert.acknowledged && (
                      <button
                        onClick={() => acknowledgeAlert(alert.id, profile?.id ?? "admin")}
                        style={{ padding: "2px 8px", background: "rgba(34,211,238,0.2)", border: "1px solid rgba(34,211,238,0.3)", borderRadius: 4, color: "#22d3ee", fontSize: 10, cursor: "pointer" }}
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const monitorStatusColors: Record<GameMonitorMetrics["status"], string> = {
  healthy: "#34d399",
  warning: "#f5c24b",
  critical: "#ef4444",
  offline: "#6b7280",
};


/**
 * RTP Certification Dashboard
 */
export interface RTPCertification {
  gameId: string;
  gameName: string;
  targetRtp: number;
  certifiedRtp: number;
  sampleSize: number;
  confidenceLevel: number;
  marginOfError: number;
  status: "certified" | "pending" | "failed" | "expired";
  certifiedAt: number;
  expiresAt: number;
  auditor: string;
  certificateId: string;
}

export interface RTPSample {
  gameId: string;
  timestamp: number;
  rounds: number;
  wagered: number;
  paidOut: number;
  rtp: number;
}

class RTPCertificationManager {
  private certifications = new Map<string, RTPCertification>();
  private samples = new Map<string, RTPSample[]>();
  private subscribers = new Set<(certs: RTPCertification[]) => void>();

  constructor() {
    this.initializeCertifications();
  }

  private initializeCertifications(): void {
    const games = [
      { id: "crash", name: "Crash", target: 0.97 },
      { id: "mines", name: "Mines", target: 0.96 },
      { id: "plinko", name: "Plinko", target: 0.965 },
      { id: "dice", name: "Dice", target: 0.97 },
      { id: "wheel", name: "Wheel", target: 0.933 },
      { id: "roulette", name: "Roulette", target: 0.973 },
      { id: "blackjack", name: "Blackjack", target: 0.995 },
      { id: "baccarat", name: "Baccarat", target: 0.989 },
      { id: "aztec-gold", name: "Aztec Gold", target: 0.96 },
      { id: "solara", name: "Solara", target: 0.965 },
      { id: "naga-fortune", name: "Naga Fortune", target: 0.96 },
    ];

    games.forEach((g) => {
      const now = Date.now();
      const year = 365 * 24 * 60 * 60 * 1000;
      this.certifications.set(g.id, {
        gameId: g.id,
        gameName: g.name,
        targetRtp: g.target,
        certifiedRtp: g.target + (Math.random() - 0.5) * 0.005,
        sampleSize: 1000000 + Math.floor(Math.random() * 5000000),
        confidenceLevel: 0.99,
        marginOfError: 0.001 + Math.random() * 0.002,
        status: "certified",
        certifiedAt: now - Math.floor(Math.random() * year),
        expiresAt: now + year - Math.floor(Math.random() * year),
        auditor: "iTech Labs",
        certificateId: `CERT-${g.id.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`,
      });
    });
  }

  getCertifications(): RTPCertification[] {
    return Array.from(this.certifications.values());
  }

  getCertification(gameId: string): RTPCertification | undefined {
    return this.certifications.get(gameId);
  }

  async runCertification(gameId: string, sampleSize: number): Promise<RTPCertification> {
    // Simulate certification process
    await new Promise((resolve) => setTimeout(resolve, 3000));

    const target = this.certifications.get(gameId)?.targetRtp || 0.96;
    const actualRtp = target + (Math.random() - 0.5) * 0.01;
    const marginOfError = 1.96 * Math.sqrt((actualRtp * (1 - actualRtp)) / sampleSize);

    const cert: RTPCertification = {
      gameId,
      gameName: this.certifications.get(gameId)?.gameName || gameId,
      targetRtp: target,
      certifiedRtp: actualRtp,
      sampleSize,
      confidenceLevel: 0.99,
      marginOfError,
      status: Math.abs(actualRtp - target) < marginOfError ? "certified" : "failed",
      certifiedAt: Date.now(),
      expiresAt: Date.now() + 365 * 24 * 60 * 60 * 1000,
      auditor: "iTech Labs",
      certificateId: `CERT-${gameId.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`,
    };

    this.certifications.set(gameId, cert);
    this.notifySubscribers();

    return cert;
  }

  addSample(sample: RTPSample): void {
    if (!this.samples.has(sample.gameId)) {
      this.samples.set(sample.gameId, []);
    }
    this.samples.get(sample.gameId)!.push(sample);
    // Keep last 10000 samples
    const samples = this.samples.get(sample.gameId)!;
    if (samples.length > 10000) samples.splice(0, samples.length - 10000);
  }

  getSamples(gameId: string): RTPSample[] {
    return this.samples.get(gameId) || [];
  }

  subscribe(callback: (certs: RTPCertification[]) => void): () => void {
    this.subscribers.add(callback);
    callback(Array.from(this.certifications.values()));
    return () => this.subscribers.delete(callback);
  }

  private notifySubscribers(): void {
    this.subscribers.forEach((cb) => cb(Array.from(this.certifications.values())));
  }
}

export const rtpCertificationManager = new RTPCertificationManager();

/**
 * React hook for RTP certification
 */
export function useRPTCertification() {
  const [certifications, setCertifications] = useState<RTPCertification[]>([]);
  const [running, setRunning] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = rtpCertificationManager.subscribe(setCertifications);
    return unsubscribe;
  }, []);

  const runCertification = useCallback(async (gameId: string, sampleSize = 1000000) => {
    setRunning(gameId);
    try {
      await rtpCertificationManager.runCertification(gameId, sampleSize);
    } finally {
      setRunning(null);
    }
  }, []);

  return { certifications, running, runCertification };
}

/**
 * RTP Certification Dashboard Component
 */
export interface RPTCertificationDashboardProps {
  className?: string;
  style?: React.CSSProperties;
}

export function RPTCertificationDashboard({ className = "", style = {} }: RPTCertificationDashboardProps) {
  const { certifications, running, runCertification } = useRPTCertification();

  const statusColors: Record<RTPCertification["status"], string> = {
    certified: "#34d399",
    pending: "#f5c24b",
    failed: "#ef4444",
    expired: "#6b7280",
  };

  return (
    <div className={`rtp-certification-dashboard ${className}`} style={{ display: "flex", flexDirection: "column", gap: 16, ...style }}>
      <h2 style={{ fontSize: 20, fontWeight: 700 }}>RTP Certification Dashboard</h2>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(350, 1fr))", gap: 12 }}>
        {certifications.map((cert) => (
          <div
            key={cert.gameId}
            style={{
              padding: 16,
              background: "rgba(255,255,255,0.02)",
              border: `1px solid ${statusColors[cert.status]}44`,
              borderRadius: 12,
              borderLeft: `4px solid ${statusColors[cert.status]}`,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ fontSize: 14, fontWeight: 600 }}>{cert.gameName}</h3>
              <span
                style={{
                  padding: "2px 8px",
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 600,
                  background: statusColors[cert.status] + "22",
                  color: statusColors[cert.status],
                  textTransform: "uppercase",
                }}
              >
                {cert.status}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8, marginBottom: 12 }}>
              <div>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 20, color: "#22d3ee" }}>
                  {(cert.certifiedRtp * 100).toFixed(4)}%
                </div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Certified RTP</div>
              </div>
              <div>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 20, color: "#f5c24b" }}>
                  {(cert.targetRtp * 100).toFixed(4)}%
                </div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Target RTP</div>
              </div>
              <div>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: "#a78bfa" }}>
                  ±{(cert.marginOfError * 100).toFixed(4)}%
                </div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Margin of Error</div>
              </div>
              <div>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: "#34d399" }}>
                  {(cert.confidenceLevel * 100).toFixed(0)}%
                </div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Confidence</div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8, marginBottom: 12, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,0.05)" }}>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: "#f5c24b" }}>
                  {cert.sampleSize.toLocaleString()}
                </div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Sample Size</div>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 16, color: "#a78bfa" }}>
                  {cert.auditor}
                </div>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)" }}>Auditor</div>
              </div>
            </div>

            <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,0.05)", display: "flex", justifyContent: "space-between", fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
              <span>Certified: <span style={{ color: "white", fontWeight: 600 }}>{new Date(cert.certifiedAt).toLocaleDateString()}</span></span>
              <span>Expires: <span style={{ color: cert.expiresAt < Date.now() ? "#ef4444" : "white", fontWeight: 600 }}>{new Date(cert.expiresAt).toLocaleDateString()}</span></span>
            </div>

            <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
              <button
                onClick={() => runCertification(cert.gameId)}
                disabled={running === cert.gameId}
                style={{
                  flex: 1,
                  padding: "10px",
                  background: running === cert.gameId ? "rgba(255,255,255,0.05)" : "linear-gradient(135deg, #22d3ee, #a78bfa)",
                  border: "none",
                  borderRadius: 8,
                  color: running === cert.gameId ? "rgba(255,255,255,0.5)" : "#0d1117",
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: running === cert.gameId ? "not-allowed" : "pointer",
                }}
              >
                {running === cert.gameId ? "CERTIFYING..." : "Re-Certify"}
              </button>
              <button style={{ padding: "10px 16px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "rgba(255,255,255,0.7)", fontWeight: 600, fontSize: 12, cursor: "pointer" }}>
                View Certificate
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Player Session Replay
 */
export interface SessionReplayEvent {
  timestamp: number;
  type: "bet" | "action" | "result" | "cashout" | "error";
  gameId: string;
  data: any;
  balanceBefore: number;
  balanceAfter: number;
}

export interface PlayerSession {
  sessionId: string;
  userId: string;
  username: string;
  startTime: number;
  endTime?: number;
  duration: number;
  gamesPlayed: string[];
  totalWagered: number;
  totalWon: number;
  netProfit: number;
  events: SessionReplayEvent[];
  ipAddress: string;
  device: string;
  location: string;
  flagged: boolean;
  flags: string[];
}

class SessionReplayManager {
  private sessions = new Map<string, PlayerSession>();
  private subscribers = new Map<string, Set<(session: PlayerSession) => void>>();

  constructor() {
    this.generateSampleSessions();
  }

  private generateSampleSessions(): void {
    const now = Date.now();
    const games = ["crash", "mines", "plinko", "dice", "wheel", "roulette", "blackjack", "aztec-gold", "solara"];

    for (let i = 0; i < 50; i++) {
      const startTime = now - Math.floor(Math.random() * 7 * 24 * 60 * 60 * 1000);
      const duration = Math.floor(Math.random() * 2 * 60 * 60 * 1000) + 5 * 60 * 1000;
      const sessionGames = games.slice(0, Math.floor(Math.random() * 5) + 1);
      const events: SessionReplayEvent[] = [];

      let balance = 10000 + Math.floor(Math.random() * 50000);
      let totalWagered = 0;
      let totalWon = 0;

      for (let j = 0; j < Math.floor(Math.random() * 50) + 10; j++) {
        const gameId = sessionGames[Math.floor(Math.random() * sessionGames.length)];
        const bet = Math.floor(Math.random() * 1000) + 10;
        const won = Math.random() > 0.5;
        const multiplier = won ? 1 + Math.random() * 10 : 0;
        const payout = won ? Math.floor(bet * multiplier) : 0;

        balance = balance - bet + payout;
        totalWagered += bet;
        totalWon += payout;

        events.push({
          timestamp: startTime + j * (duration / 50),
          type: won ? "result" : "result",
          gameId,
          data: { bet, multiplier, payout, won },
          balanceBefore: balance + bet - payout,
          balanceAfter: balance,
        });
      }

      const session: PlayerSession = {
        sessionId: `sess_${Date.now()}_${i}`,
        userId: `user_${Math.floor(Math.random() * 10000)}`,
        username: `Player${Math.floor(Math.random() * 10000)}`,
        startTime,
        endTime: startTime + duration,
        duration,
        gamesPlayed: sessionGames,
        totalWagered,
        totalWon,
        netProfit: totalWon - totalWagered,
        events,
        ipAddress: `192.168.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`,
        device: ["Desktop", "Mobile", "Tablet"][Math.floor(Math.random() * 3)],
        location: ["US", "UK", "DE", "JP", "BR", "TH"][Math.floor(Math.random() * 6)],
        flagged: Math.random() < 0.1,
        flags: Math.random() < 0.1 ? ["high_velocity", "unusual_pattern"] : [],
      };

      this.sessions.set(session.sessionId, session);
    }
  }

  getSession(sessionId: string): PlayerSession | undefined {
    return this.sessions.get(sessionId);
  }

  getAllSessions(): PlayerSession[] {
    return Array.from(this.sessions.values()).sort((a, b) => b.startTime - a.startTime);
  }

  getSessionsByUser(userId: string): PlayerSession[] {
    return Array.from(this.sessions.values()).filter((s) => s.userId === userId);
  }

  getFlaggedSessions(): PlayerSession[] {
    return Array.from(this.sessions.values()).filter((s) => s.flagged);
  }

  subscribe(sessionId: string, callback: (session: PlayerSession) => void): () => void {
    if (!this.subscribers.has(sessionId)) {
      this.subscribers.set(sessionId, new Set());
    }
    this.subscribers.get(sessionId)!.add(callback);

    const session = this.sessions.get(sessionId);
    if (session) callback(session);

    return () => this.subscribers.get(sessionId)?.delete(callback);
  }
}

export const sessionReplayManager = new SessionReplayManager();

/**
 * React hook for session replay
 */
export function useSessionReplay(sessionId: string) {
  const [session, setSession] = useState<PlayerSession | null>(null);
  const [currentEventIndex, setCurrentEventIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playbackRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const unsubscribe = sessionReplayManager.subscribe(sessionId, setSession);
    return unsubscribe;
  }, [sessionId]);

  const play = useCallback(() => {
    if (!session || currentEventIndex >= session.events.length - 1) return;
    setPlaying(true);
    playbackRef.current = setInterval(() => {
      setCurrentEventIndex((prev) => {
        if (prev >= session.events.length - 1) {
          setPlaying(false);
          if (playbackRef.current) clearInterval(playbackRef.current);
          return prev;
        }
        return prev + 1;
      });
    }, 1000);
  }, [session, currentEventIndex]);

  const pause = useCallback(() => {
    setPlaying(false);
    if (playbackRef.current) clearInterval(playbackRef.current);
  }, []);

  const seek = useCallback((index: number) => {
    setCurrentEventIndex(Math.max(0, Math.min(index, (session?.events.length ?? 1) - 1)));
  }, [session]);

  const reset = useCallback(() => {
    setCurrentEventIndex(0);
    setPlaying(false);
    if (playbackRef.current) clearInterval(playbackRef.current);
  }, []);

  return { session, currentEventIndex, playing, play, pause, seek, reset };
}

/**
 * Session Replay Component
 */
export interface SessionReplayProps {
  sessionId: string;
  className?: string;
  style?: React.CSSProperties;
}

export function SessionReplay({ sessionId, className = "", style = {} }: SessionReplayProps) {
  const { session, currentEventIndex, playing, play, pause, seek, reset } = useSessionReplay(sessionId);

  if (!session) {
    return <div style={{ padding: 20, textAlign: "center", color: "rgba(255,255,255,0.5)" }}>Loading session...</div>;
  }

  const currentEvent = session.events[currentEventIndex];
  const progress = session.events.length > 0 ? (currentEventIndex / (session.events.length - 1)) * 100 : 0;

  return (
    <div className={`session-replay ${className}`} style={{ display: "flex", flexDirection: "column", gap: 16, ...style }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 12, borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>{session.username}</h3>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", display: "flex", gap: 16, marginTop: 4 }}>
            <span>Session: {session.sessionId}</span>
            <span>Duration: {(session.duration / 60000).toFixed(1)} min</span>
            <span>Games: {session.gamesPlayed.length}</span>
            <span>Net: <span style={{ color: session.netProfit >= 0 ? "#34d399" : "#ef4444", fontWeight: 600 }}>{fmt(session.netProfit)}</span></span>
            {session.flagged && <span style={{ color: "#ef4444", fontWeight: 600 }}>⚠ FLAGGED</span>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>{new Date(session.startTime).toLocaleString()}</span>
          {session.endTime && <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>{new Date(session.endTime).toLocaleString()}</span>}
        </div>
      </div>

      {/* Progress bar */}
      <div style={{ height: 4, background: "rgba(255,255,255,0.1)", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${progress}%`, background: "linear-gradient(90deg, #22d3ee, #a78bfa)", borderRadius: 2, transition: "width 0.1s" }} />
      </div>

      {/* Controls */}
      <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
        <button onClick={reset} style={{ padding: "8px 16px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "rgba(255,255,255,0.7)", fontSize: 12, cursor: "pointer" }}>⏮</button>
        <button onClick={playing ? pause : play} style={{ padding: "8px 16px", background: playing ? "rgba(239,68,68,0.2)" : "rgba(52,211,153,0.2)", border: `1px solid ${playing ? "rgba(239,68,68,0.3)" : "rgba(52,211,153,0.3)"}`, borderRadius: 8, color: playing ? "#ef4444" : "#34d399", fontSize: 12, cursor: "pointer" }}>
          {playing ? "⏸" : "▶"}
        </button>
        <button onClick={() => seek(currentEventIndex + 1)} style={{ padding: "8px 16px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, color: "rgba(255,255,255,0.7)", fontSize: 12, cursor: "pointer" }}>⏭</button>
      </div>

      {/* Event timeline */}
      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column-reverse", gap: 8, padding: 8 }}>
        {session.events.slice().reverse().map((event, reverseIndex) => {
          const index = session.events.length - 1 - reverseIndex;
          const isCurrent = index === currentEventIndex;

          return (
            <div
              key={event.timestamp}
              style={{
                display: "flex",
                gap: 12,
                padding: 12,
                background: isCurrent ? "rgba(34,211,238,0.1)" : "rgba(255,255,255,0.02)",
                border: `1px solid ${isCurrent ? "rgba(34,211,238,0.3)" : "rgba(255,255,255,0.05)"}`,
                borderRadius: 8,
                borderLeft: isCurrent ? "4px solid #22d3ee" : "none",
              }}
            >
              <div style={{ width: 80, textAlign: "center", fontSize: 10, color: "rgba(255,255,255,0.4)" }}>
                {new Date(event.timestamp).toLocaleTimeString()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                  <span style={{ fontWeight: 600, fontSize: 12, textTransform: "uppercase", color: event.type === "result" ? (event.data.won ? "#34d399" : "#ef4444") : "#22d3ee" }}>
                    {event.type}
                  </span>
                  <span style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>{event.gameId}</span>
                </div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.6)", display: "flex", gap: 16 }}>
                  <span>Bet: <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600 }}>{fmt(event.data.bet)}</span></span>
                  {event.data.multiplier && <span>×{event.data.multiplier.toFixed(2)}</span>}
                  {event.data.payout && <span>Payout: <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600, color: "#34d399" }}>{fmt(event.data.payout)}</span></span>}
                </div>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>
                  Balance: <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 600, color: event.balanceAfter >= event.balanceBefore ? "#34d399" : "#ef4444" }}>{fmt(event.balanceAfter)}</span>
                  <span style={{ marginLeft: 16 }}>({event.balanceAfter >= event.balanceBefore ? "+" : ""}{fmt(event.balanceAfter - event.balanceBefore)})</span>
                </div>
              </div>
              <div style={{ width: 12, background: isCurrent ? "linear-gradient(180deg, #22d3ee, #a78bfa)" : "transparent", borderRadius: "0 8px 8px 0" }} />
            </div>
          );
        })}
      </div>

      {/* Current event details */}
      {currentEvent && (
        <div style={{ padding: 16, background: "rgba(34,211,238,0.05)", border: "1px solid rgba(34,211,238,0.2)", borderRadius: 8 }}>
          <h4 style={{ fontSize: 12, fontWeight: 600, color: "#22d3ee", marginBottom: 8 }}>Event Details</h4>
          <pre style={{ fontSize: 10, color: "rgba(255,255,255,0.7)", overflow: "auto", maxHeight: 200 }}>{JSON.stringify(currentEvent, null, 2)}</pre>
        </div>
      )}
    </div>
  );
}

/**
 * Fraud Detection Alerts
 */
export interface FraudAlert {
  id: string;
  userId: string;
  username: string;
  type: "velocity" | "pattern" | "collusion" | "bot" | "multi_account" | "chargeback" | "bonus_abuse";
  severity: "low" | "medium" | "high" | "critical";
  score: number; // 0-100
  description: string;
  evidence: string[];
  timestamp: number;
  status: "open" | "investigating" | "resolved" | "false_positive";
  assignedTo?: string;
  resolvedAt?: number;
  actionsTaken: string[];
}

class FraudDetectionManager {
  private alerts: FraudAlert[] = [];
  private subscribers = new Set<(alerts: FraudAlert[]) => void>();
  private detectionInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.generateSampleAlerts();
    this.startDetection();
  }

  private generateSampleAlerts(): void {
    const types: FraudAlert["type"][] = ["velocity", "pattern", "collusion", "bot", "multi_account", "chargeback", "bonus_abuse"];
    const users = Array.from({ length: 100 }, (_, i) => ({ id: `user_${i}`, username: `Player${i}` }));

    for (let i = 0; i < 30; i++) {
      const user = users[Math.floor(Math.random() * users.length)];
      const type = types[Math.floor(Math.random() * types.length)];
      const severity = ["low", "medium", "high", "critical"][Math.floor(Math.random() * 4)] as FraudAlert["severity"];

      this.alerts.push({
        id: `fraud_${Date.now()}_${i}`,
        userId: user.id,
        username: user.username,
        type,
        severity,
        score: Math.floor(Math.random() * 100),
        description: this.getDescription(type),
        evidence: this.getEvidence(type),
        timestamp: Date.now() - Math.floor(Math.random() * 7 * 24 * 60 * 60 * 1000),
        status: ["open", "investigating", "resolved", "false_positive"][Math.floor(Math.random() * 4)] as FraudAlert["status"],
        assignedTo: Math.random() > 0.5 ? "admin_1" : undefined,
        resolvedAt: Math.random() > 0.7 ? Date.now() - Math.floor(Math.random() * 24 * 60 * 60 * 1000) : undefined,
        actionsTaken: Math.random() > 0.5 ? ["account_reviewed", "limits_adjusted"] : [],
      });
    }
  }

  private getDescription(type: FraudAlert["type"]): string {
    const descriptions: Record<FraudAlert["type"], string> = {
      velocity: "Unusually high betting velocity detected",
      pattern: "Suspicious betting pattern identified",
      collusion: "Possible collusion between accounts",
      bot: "Automated bot behavior detected",
      multi_account: "Multiple accounts from same device/IP",
      chargeback: "Chargeback dispute filed",
      bonus_abuse: "Bonus terms violation detected",
    };
    return descriptions[type];
  }

  private getEvidence(type: FraudAlert["type"]): string[] {
    const evidence: Record<FraudAlert["type"], string[]> = {
      velocity: ["50+ bets/minute", "Consistent timing patterns", "No human-like pauses"],
      pattern: ["Identical bet sequences", "Martingale progression", "Always max bet on wins"],
      collusion: ["Same IP address", "Coordinated bet timing", "Opposite bets on same game"],
      bot: ["Perfect timing", "No mouse movement", "24/7 activity"],
      multi_account: ["Shared device fingerprint", "Same deposit methods", "Linked withdrawals"],
      chargeback: ["Deposit disputed", "Multiple chargebacks", "VPN usage"],
      bonus_abuse: ["Bonus claimed on multiple accounts", "Wagering requirements met instantly", "Patterned bonus hunting"],
    };
    return evidence[type];
  }

  private startDetection(): void {
    this.detectionInterval = setInterval(() => {
      // In production, run actual detection algorithms
      // For now, occasionally add new alerts
      if (Math.random() < 0.1) {
        this.generateSampleAlerts();
        this.notifySubscribers();
      }
    }, 60000);
  }

  getAlerts(): FraudAlert[] {
    return [...this.alerts].sort((a, b) => b.timestamp - a.timestamp);
  }

  getOpenAlerts(): FraudAlert[] {
    return this.alerts.filter((a) => a.status === "open" || a.status === "investigating");
  }

  subscribe(callback: (alerts: FraudAlert[]) => void): () => void {
    this.subscribers.add(callback);
    callback(this.getAlerts());
    return () => this.subscribers.delete(callback);
  }

  updateAlert(alertId: string, updates: Partial<FraudAlert>): void {
    const alert = this.alerts.find((a) => a.id === alertId);
    if (alert) {
      Object.assign(alert, updates);
      this.notifySubscribers();
    }
  }

  private notifySubscribers(): void {
    this.subscribers.forEach((cb) => cb(this.getAlerts()));
  }

  destroy(): void {
    if (this.detectionInterval) clearInterval(this.detectionInterval);
    this.subscribers.clear();
    this.alerts = [];
  }
}

export const fraudDetectionManager = new FraudDetectionManager();

/**
 * React hook for fraud alerts
 */
export function useFraudAlerts() {
  const [alerts, setAlerts] = useState<FraudAlert[]>([]);

  useEffect(() => {
    const unsubscribe = fraudDetectionManager.subscribe(setAlerts);
    return unsubscribe;
  }, []);

  const updateAlert = fraudDetectionManager.updateAlert.bind(fraudDetectionManager);

  return { alerts, updateAlert };
}

/**
 * Fraud Alerts Dashboard Component
 */
export interface FraudAlertsDashboardProps {
  className?: string;
  style?: React.CSSProperties;
}

export function FraudAlertsDashboard({ className = "", style = {} }: FraudAlertsDashboardProps) {
  const { alerts, updateAlert } = useFraudAlerts();
  const [filter, setFilter] = useState<"all" | "open" | "high">("all");

  const filteredAlerts = alerts.filter((a) => {
    if (filter === "all") return true;
    if (filter === "open") return a.status === "open" || a.status === "investigating";
    if (filter === "high") return a.severity === "high" || a.severity === "critical";
    return true;
  });

  const severityColors: Record<FraudAlert["severity"], string> = {
    low: "#34d399",
    medium: "#f5c24b",
    high: "#f97316",
    critical: "#ef4444",
  };

  const statusColors: Record<FraudAlert["status"], string> = {
    open: "#22d3ee",
    investigating: "#f5c24b",
    resolved: "#34d399",
    false_positive: "#6b7280",
  };

  return (
    <div className={`fraud-alerts-dashboard ${className}`} style={{ display: "flex", flexDirection: "column", gap: 16, ...style }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ fontSize: 20, fontWeight: 700 }}>Fraud Detection</h2>
        <div style={{ display: "flex", gap: 8 }}>
          {["all", "open", "high"].map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f as any)}
              style={{
                padding: "6px 12px",
                background: filter === f ? "rgba(34,211,238,0.2)" : "rgba(255,255,255,0.05)",
                border: `1px solid ${filter === f ? "rgba(34,211,238,0.5)" : "rgba(255,255,255,0.1)"}`,
                borderRadius: 6,
                color: filter === f ? "#22d3ee" : "rgba(255,255,255,0.7)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)} ({filteredAlerts.length})
            </button>
          ))}
        </div>
      </div>

      {filteredAlerts.length === 0 ? (
        <div style={{ textAlign: "center", padding: 40, color: "rgba(255,255,255,0.4)" }}>No fraud alerts</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(400, 1fr))", gap: 12 }}>
          {filteredAlerts.map((alert) => (
            <div
              key={alert.id}
              style={{
                padding: 16,
                background: "rgba(255,255,255,0.02)",
                border: `1px solid ${severityColors[alert.severity]}44`,
                borderRadius: 12,
                borderLeft: `4px solid ${severityColors[alert.severity]}`,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <h3 style={{ fontSize: 14, fontWeight: 600 }}>{alert.username}</h3>
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 4,
                        fontSize: 10,
                        fontWeight: 600,
                        background: severityColors[alert.severity] + "22",
                        color: severityColors[alert.severity],
                        textTransform: "uppercase",
                      }}
                    >
                      {alert.severity}
                    </span>
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 4,
                        fontSize: 10,
                        fontWeight: 600,
                        background: statusColors[alert.status] + "22",
                        color: statusColors[alert.status],
                        textTransform: "capitalize",
                      }}
                    >
                      {alert.status.replace("_", " ")}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>{alert.type.replace("_", " ")}</div>
                </div>
                <div style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18, color: severityColors[alert.severity] }}>
                  {alert.score}/100
                </div>
              </div>

              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.8)", marginBottom: 8 }}>{alert.description}</div>

              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 10, color: "rgba(255,255,255,0.5)", marginBottom: 4 }}>Evidence:</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {alert.evidence.map((e, i) => (
                    <span key={i} style={{ fontSize: 10, padding: "2px 6px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 4, color: "rgba(255,255,255,0.6)" }}>
                      {e}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, justifyContent: "space-between", paddingTop: 12, borderTop: "1px solid rgba(255,255,255,0.05)" }}>
                <div style={{ fontSize: 11, color: "rgba(255,255,255,0.5)" }}>
                  {new Date(alert.timestamp).toLocaleString()}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {alert.status === "open" && (
                    <button
                      onClick={() => updateAlert(alert.id, { status: "investigating" })}
                      style={{ padding: "4px 10px", background: "rgba(34,211,238,0.2)", border: "1px solid rgba(34,211,238,0.3)", borderRadius: 4, color: "#22d3ee", fontSize: 10, cursor: "pointer" }}
                    >
                      Investigate
                    </button>
                  )}
                  {alert.status === "investigating" && (
                    <button
                      onClick={() => updateAlert(alert.id, { status: "resolved", resolvedAt: Date.now(), actionsTaken: [...alert.actionsTaken, "investigation_completed"] })}
                      style={{ padding: "4px 10px", background: "rgba(52,211,153,0.2)", border: "1px solid rgba(52,211,153,0.3)", borderRadius: 4, color: "#34d399", fontSize: 10, cursor: "pointer" }}
                    >
                      Resolve
                    </button>
                  )}
                  <button
                    onClick={() => updateAlert(alert.id, { status: "false_positive" })}
                    style={{ padding: "4px 10px", background: "rgba(107,114,128,0.2)", border: "1px solid rgba(107,114,128,0.3)", borderRadius: 4, color: "#6b7280", fontSize: 10, cursor: "pointer" }}
                  >
                    False Positive
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const severityColors: Record<FraudAlert["severity"], string> = {
  low: "#34d399",
  medium: "#f5c24b",
  high: "#f97316",
  critical: "#ef4444",
};

const fraudStatusColors: Record<FraudAlert["status"], string> = {
  open: "#22d3ee",
  investigating: "#f5c24b",
  resolved: "#34d399",
  false_positive: "#6b7280",
};
