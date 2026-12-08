"use client";

export function Pagination({ page, total, onChange, th, label }: {
  page: number; total: number; onChange: (page: number) => void; th: boolean; label: string;
}) {
  const pages = Math.max(1, total);
  const current = Math.min(page, pages);
  if (pages <= 1) return null;
  const visible = [...new Set([1, pages, current - 1, current, current + 1])].filter(n => n > 0 && n <= pages).sort((a, b) => a - b);
  const cls = "min-h-10 min-w-10 rounded-lg border border-white/15 px-2 text-xs disabled:opacity-30";
  return <nav aria-label={label} className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
    <button type="button" className={cls} disabled={current === 1} onClick={() => onChange(current - 1)}>{th ? "ก่อนหน้า" : "Previous"}</button>
    {visible.map((n, i) => <span key={n} className="contents">
      {i > 0 && n - visible[i - 1] > 1 && <span aria-hidden className="px-1 text-white/40">…</span>}
      <button type="button" aria-current={n === current ? "page" : undefined} className={`${cls} ${n === current ? "bg-gold font-bold text-black" : "text-white/70"}`} onClick={() => onChange(n)}>{n}</button>
    </span>)}
    <button type="button" className={cls} disabled={current === pages} onClick={() => onChange(current + 1)}>{th ? "ถัดไป" : "Next"}</button>
    <span className="w-full text-center text-xs text-white/40">{current} / {pages}</span>
  </nav>;
}
