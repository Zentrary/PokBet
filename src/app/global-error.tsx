"use client";

/**
 * Root-level error boundary — wraps the whole app, including the root layout. Inline styles only
 * (no theme imports) so it still renders when the design system itself failed to load.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="th">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0e1116",
          color: "#eef1f3",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ maxWidth: 420, padding: "0 24px", textAlign: "center" }}>
          <div style={{ fontSize: 12, letterSpacing: "0.2em", color: "#33ff88", fontWeight: 700 }}>
            ERROR
          </div>
          <h1 style={{ fontSize: 28, fontWeight: 800, margin: "16px 0 8px" }}>เกิดข้อผิดพลาด</h1>
          <p style={{ fontSize: 14, color: "#8d93a0", lineHeight: 1.7 }}>
            ระบบขัดข้องชั่วคราว — ลองใหม่อีกครั้ง
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 24,
              height: 44,
              padding: "0 24px",
              borderRadius: 10,
              border: "none",
              background: "#33ff88",
              color: "#0a1a12",
              fontSize: 14,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            ลองอีกครั้ง
          </button>
        </div>
      </body>
    </html>
  );
}
