"use client";
import { useDeferredEffect } from "@/lib/use-deferred-effect";
import { useCallback, useRef, useState } from "react";
import {
  BadgeCheck,
  Banknote,
  Check,
  Clock,
  Copy,
  FileUp,
  Landmark,
  RefreshCw,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth, useToast } from "@/components/providers";
import { useConfirm } from "@/components/confirm";
import { useI18n } from "@/lib/i18n";
import {
  Button,
  Card,
  Input,
  Modal,
  Select,
  Skeleton,
  Badge,
} from "@/components/ui";
import { Avatar } from "@/components/avatar";
import { fmt, fmtDateTime } from "@/lib/utils";

type Row = {
  id: string;
  user_id: string;
  ref_code: string;
  username_snapshot: string | null;
  points_spent: number;
  amount_thb: number;
  fee_thb: number;
  receive_thb: number;
  bank_name: string;
  account_no: string;
  account_name: string;
  processing_by: string | null;
  processing_at: string | null;
  transfer_reference: string | null;
  status: string;
  slip_path: string | null;
  admin_note: string | null;
  reject_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  paid_at: string | null;
  username?: string;
  avatar_url?: string | null;
  history?: { paid: number; paid_amount: number; rejected: number };
};

type Stats = {
  processing: number;
  processing_amount: number;
  pending: number;
  pending_amount: number;
  pending_points: number;
  paid_today: number;
  paid_amount_today: number;
  paid_amount_30d: number;
  paid_amount_total: number;
  rejected_total: number;
  requests_total: number;
};

const SELECT =
  "id,user_id,ref_code,username_snapshot,points_spent,amount_thb,fee_thb,receive_thb,bank_name,account_no,account_name,status,slip_path,admin_note,reject_reason,created_at,reviewed_at,paid_at,processing_by,processing_at,transfer_reference";

const statusStyle: Record<string, string> = {
  processing: "border-blue-400/30 bg-blue-500/10 text-blue-300",
  pending: "border-amber-400/30 bg-amber-500/10 text-amber-300",
  paid: "border-emerald-400/30 bg-emerald-500/10 text-emerald-300",
  rejected: "border-red-400/30 bg-red-500/10 text-red-300",
  cancelled: "border-white/15 bg-white/5 text-white/50",
};

export default function AdminWithdrawals() {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const { profile } = useAuth();
  const confirm = useConfirm();
  const th = lang === "th";

  const [rows, setRows] = useState<Row[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [status, setStatus] = useState("pending");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Row | null>(null);
  const [slipUrl, setSlipUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [draft, setDraft] = useState<{
    id: string;
    slip: string | null;
    note: string;
    reference: string;
  } | null>(null);
  const detailGeneration = useRef(0);
  const pendingSlip = draft?.id === viewing?.id ? (draft?.slip ?? null) : null;
  const note = draft?.id === viewing?.id ? (draft?.note ?? "") : "";
  const reference = draft?.id === viewing?.id ? (draft?.reference ?? "") : "";
  const ownsProcessing =
    viewing?.status === "processing" && viewing.processing_by === profile?.id;
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [reason, setReason] = useState("เลขบัญชีไม่ถูกต้อง");

  const load = useCallback(async () => {
    let query = supabase
      .from("tcg_withdrawals")
      .select(SELECT)
      .order("created_at", { ascending: false })
      .limit(200);
    if (status !== "all") query = query.eq("status", status);
    const [{ data, error }, { data: st }] = await Promise.all([
      query,
      supabase.rpc("tcg_admin_withdrawal_stats"),
    ]);
    if (error) {
      push(error.message, "error");
      return;
    }
    const list = (data as Row[]) ?? [];
    setStats((st as Stats) ?? null);

    if (list.length) {
      const ids = [...new Set(list.map((r) => r.user_id))];
      const [{ data: profs }, { data: all }] = await Promise.all([
        supabase
          .from("tcg_profiles")
          .select("id,username,avatar_url")
          .in("id", ids),
        supabase
          .from("tcg_withdrawals")
          .select("user_id,status,amount_thb")
          .in("user_id", ids),
      ]);
      const pmap = new Map((profs ?? []).map((p) => [p.id, p]));
      const hist = new Map<
        string,
        { paid: number; paid_amount: number; rejected: number }
      >();
      (all ?? []).forEach(
        (r: { user_id: string; status: string; amount_thb: number }) => {
          const h = hist.get(r.user_id) ?? {
            paid: 0,
            paid_amount: 0,
            rejected: 0,
          };
          if (r.status === "paid") {
            h.paid += 1;
            h.paid_amount += Number(r.amount_thb || 0);
          }
          if (r.status === "rejected") h.rejected += 1;
          hist.set(r.user_id, h);
        },
      );
      list.forEach((r) => {
        const p = pmap.get(r.user_id) as
          { username: string; avatar_url: string | null } | undefined;
        r.username = p?.username ?? r.username_snapshot ?? "—";
        r.avatar_url = p?.avatar_url ?? null;
        r.history = hist.get(r.user_id);
      });
    }
    setRows(list);
  }, [status, push]);

  useDeferredEffect(() => load(), [load]);

  const shown = (rows ?? []).filter((r) => {
    if (!q.trim()) return true;
    const s = q.trim().toLowerCase();
    return (
      r.username?.toLowerCase().includes(s) ||
      r.ref_code.toLowerCase().includes(s) ||
      (/\d/.test(s) && r.account_no.includes(s.replace(/\D/g, ""))) ||
      r.account_name.toLowerCase().includes(s) ||
      r.bank_name.toLowerCase().includes(s)
    );
  });

  const closeDetail = () => {
    detailGeneration.current += 1;
    setViewing(null);
    setDraft(null);
    setSlipUrl(null);
  };

  const openDetail = async (row: Row) => {
    const generation = ++detailGeneration.current;
    setViewing(null);
    setDraft(null);
    setSlipUrl(null);
    const { data: fresh, error } = await supabase
      .from("tcg_withdrawals")
      .select(SELECT)
      .eq("id", row.id)
      .single();
    if (generation !== detailGeneration.current) return;
    if (error || !fresh) {
      push(
        th
          ? "โหลดรายการไม่สำเร็จ กรุณาลองใหม่"
          : "Could not load payout. Try again.",
        "error",
      );
      return;
    }
    const current = { ...row, ...fresh } as Row;
    setViewing(current);
    setDraft({
      id: current.id,
      slip: current.slip_path,
      note: current.admin_note ?? "",
      reference: current.transfer_reference ?? "",
    });
    if (!current.slip_path) return;
    const { data } = await supabase.storage
      .from("slips")
      .createSignedUrl(current.slip_path, 600);
    if (generation === detailGeneration.current)
      setSlipUrl(data?.signedUrl ?? null);
  };

  const claim = async (row: Row) => {
    if (busy) return;
    const ok = await confirm({
      title: th ? "รับรายการก่อนโอนเงินจริง?" : "Claim before transferring?",
      body: th
        ? "ระบบจะล็อกไม่ให้ลูกค้ายกเลิกและเจ้าหน้าที่คนอื่นรับงาน ห้ามโอนหากยังรับรายการไม่สำเร็จ หากหน้าเว็บหลุดให้ตรวจรายการธนาคารก่อนเสมอ ห้ามโอนซ้ำ"
        : "This locks customer cancellation and other operators. Transfer only after a successful claim. After any interruption, check the bank before transferring again.",
      confirmText: th ? "รับรายการและล็อกงาน" : "Claim and lock",
      tone: "gold",
    });
    if (!ok) return;
    setBusy(row.id);
    try {
      const { data, error } = await supabase.rpc("tcg_admin_claim_withdrawal", {
        p_id: row.id,
      });
      if (error || !data?.ok) throw error ?? new Error("CLAIM_FAILED");
      push(
        data.already_claimed
          ? th
            ? "คุณเคยรับรายการนี้แล้ว ตรวจธนาคารก่อน ห้ามโอนซ้ำ"
            : "Already claimed. Check the bank; do not transfer twice."
          : th
            ? "รับรายการสำเร็จ — ตรวจข้อมูลก่อนโอน"
            : "Claimed. Verify details before transferring.",
        "info",
      );
      await Promise.all([openDetail(row), load()]);
    } catch {
      push(
        th
          ? "รับรายการไม่สำเร็จหรือผลยังไม่ชัดเจน ห้ามโอน ให้รีเฟรชตรวจสอบก่อน"
          : "Claim failed or outcome is unknown. Do not transfer; refresh first.",
        "error",
      );
    } finally {
      setBusy(null);
    }
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      push(th ? `คัดลอก${what}แล้ว` : `Copied ${what}`, "success");
    } catch {
      push(th ? "คัดลอกไม่สำเร็จ" : "Copy failed", "error");
    }
  };

  const uploadSlip = async (file: File | undefined) => {
    if (!file || !viewing || !ownsProcessing || uploading || busy) return;
    if (file.size > 5 * 1024 * 1024) {
      push(th ? "ไฟล์ใหญ่เกิน 5MB" : "File exceeds 5MB", "error");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      push(th ? "รองรับ JPG / PNG / WEBP" : "JPG, PNG or WEBP only", "error");
      return;
    }
    const rowId = viewing.id;
    const generation = detailGeneration.current;
    setUploading(true);
    try {
      const ext =
        file.type === "image/png"
          ? "png"
          : file.type === "image/webp"
            ? "webp"
            : "jpg";
      const path = `withdrawals/${rowId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage
        .from("slips")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      if (generation !== detailGeneration.current) return;
      setDraft((d) => (d?.id === rowId ? { ...d, slip: path } : d));
      const { data } = await supabase.storage
        .from("slips")
        .createSignedUrl(path, 600);
      if (generation === detailGeneration.current)
        setSlipUrl(data?.signedUrl ?? null);
      push(
        th
          ? "แนบสลิปแล้ว — กรอกเลขอ้างอิงและยืนยันหลังตรวจธนาคาร"
          : "Slip uploaded. Enter the bank reference and verify the transfer.",
        "success",
      );
    } catch {
      push(
        th
          ? "อัปโหลดไม่สำเร็จ กรุณาตรวจสอบก่อนยืนยัน"
          : "Upload failed. Check before confirming.",
        "error",
      );
    } finally {
      setUploading(false);
    }
  };

  const pay = async (row: Row) => {
    if (
      busy ||
      uploading ||
      !ownsProcessing ||
      draft?.id !== row.id ||
      !pendingSlip ||
      reference.trim().length < 6
    ) {
      push(
        th
          ? "ต้องรับรายการ แนบสลิป และกรอกเลขอ้างอิงธนาคารก่อน"
          : "Claim this payout, attach its slip and enter the bank reference first.",
        "error",
      );
      return;
    }
    const command = {
      p_id: row.id,
      p_slip_path: pendingSlip,
      p_note: note.trim() || null,
      p_transfer_reference: reference.trim(),
    };
    const ok = await confirm({
      title: th ? "ยืนยันว่าโอนเงินให้ลูกค้าแล้ว?" : "Confirm the money was sent?",
      body: th
        ? "ลูกค้าจะเห็นสลิปและสถานะ “โอนแล้ว” ทันที และไม่สามารถย้อนกลับได้ (พอยต์ถูกตัดไปตั้งแต่ลูกค้าส่งคำขอ)"
        : "The customer sees the slip and a 'paid' status immediately. Points were already held when they requested it.",
      details: [
        {
          label: th ? "ลูกค้า" : "Customer",
          from: `@${row.username}`,
          to: row.ref_code,
        },
        {
          label: th ? "โอนเข้า" : "Send to",
          from: row.bank_name,
          to: `${row.account_no} · ${row.account_name}`,
        },
        {
          label: th ? "จำนวนเงิน" : "Amount",
          from: `฿${fmt(row.receive_thb ?? row.amount_thb)}`,
          to: th ? "โอนแล้ว" : "paid",
        },
      ],
      confirmText: th ? "ยืนยันการถอนเงิน" : "Confirm payout",
      tone: "gold",
    });
    if (!ok) return;
    setBusy(row.id);
    try {
      const { error } = await supabase.rpc(
        "tcg_admin_complete_withdrawal",
        command,
      );
      if (error) throw error;
      push(
        th
          ? `ยืนยันโอน ฿${fmt(row.receive_thb ?? row.amount_thb)} แล้ว`
          : `Paid ฿${fmt(row.receive_thb ?? row.amount_thb)}`,
        "success",
      );
      closeDetail();
      void load();
    } catch {
      push(
        th
          ? "ยืนยันไม่สำเร็จหรือผลยังไม่ชัดเจน ห้ามโอนซ้ำ ให้รีเฟรชตรวจสอบสถานะ ใช้เลขอ้างอิงเดิมเท่านั้น"
          : "Confirmation failed or is unknown. Do not transfer again. Refresh and reconcile using the same bank reference.",
        "error",
      );
    } finally {
      setBusy(null);
    }
  };

  const reject = async () => {
    if (!rejecting) return;
    const ok = await confirm({
      title: th ? "ปฏิเสธคำขอถอนเงิน?" : "Reject this withdrawal?",
      body: th
        ? `พอยต์ ${fmt(rejecting.points_spent)} จะคืนเข้ากระเป๋าลูกค้าทันที`
        : `${fmt(rejecting.points_spent)} points return to the customer immediately.`,
      details: [
        {
          label: `@${rejecting.username}`,
          from: rejecting.ref_code,
          to: reason || (th ? "ไม่ระบุเหตุผล" : "no reason"),
        },
      ],
      confirmText: th ? "ปฏิเสธและคืนพอยต์" : "Reject & refund",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(rejecting.id);
    const { error } = await supabase.rpc("tcg_admin_reject_withdrawal", {
      p_id: rejecting.id,
      p_reason: reason || "ไม่ระบุเหตุผล",
    });
    setBusy(null);
    if (error) {
      push(error.message, "error");
      return;
    }
    push(th ? "ปฏิเสธและคืนพอยต์แล้ว" : "Rejected & refunded", "success");
    setRejecting(null);
    setViewing(null);
    void load();
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <Banknote className="h-6 w-6 text-gold" /> {t("admin.withdrawals")}
          </h1>
          <p className="mt-1 text-xs text-white/40">
            {th
              ? "รับรายการให้สำเร็จก่อนโอนทุกครั้ง → โอนผ่านธนาคาร → แนบสลิปและเลขอ้างอิง → ยืนยัน ห้ามโอนซ้ำเมื่อผลไม่ชัดเจน"
              : "Claim first → transfer via bank → attach slip and bank reference → confirm. Never transfer twice after an uncertain outcome."}
          </p>
        </div>
        <div className="flex gap-2">
          <Select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-9 w-40 text-xs"
          >
            <option value="pending">{th ? "รอโอน" : "Pending"}</option>
            <option value="processing">
              {th ? "รับรายการแล้ว" : "Processing"}
            </option>
            <option value="paid">{th ? "โอนแล้ว" : "Paid"}</option>
            <option value="rejected">{th ? "ปฏิเสธ" : "Rejected"}</option>
            <option value="cancelled">{th ? "ลูกค้ายกเลิก" : "Cancelled"}</option>
            <option value="all">{th ? "ทั้งหมด" : "All"}</option>
          </Select>
          <Button size="sm" variant="ghost" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Card
          className={
            stats?.pending
              ? "border-amber-400/30 bg-amber-500/[0.06] p-3.5"
              : "p-3.5"
          }
        >
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-white/40">
            <Clock className="h-3 w-3" /> {th ? "รอโอน" : "Pending"}
          </div>
          <div className="mt-1 font-display text-xl font-extrabold text-amber-300">
            {fmt((stats?.pending ?? 0) + (stats?.processing ?? 0))}
          </div>
          <div className="text-[11px] text-white/35">
            ฿
            {fmt(
              Number(stats?.pending_amount ?? 0) +
                Number(stats?.processing_amount ?? 0),
            )}{" "}
            · {fmt(stats?.pending_points ?? 0)} {th ? "พอยต์พักไว้" : "pts held"}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-white/40">
            <BadgeCheck className="h-3 w-3" /> {th ? "โอนวันนี้" : "Paid today"}
          </div>
          <div className="mt-1 font-display text-xl font-extrabold text-emerald-400">
            ฿{fmt(stats?.paid_amount_today ?? 0)}
          </div>
          <div className="text-[11px] text-white/35">
            {fmt(stats?.paid_today ?? 0)} {th ? "รายการ" : "requests"}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-white/40">
            <Landmark className="h-3 w-3" /> {th ? "โอน 30 วัน" : "Paid 30d"}
          </div>
          <div className="mt-1 font-display text-xl font-extrabold">
            ฿{fmt(stats?.paid_amount_30d ?? 0)}
          </div>
          <div className="text-[11px] text-white/35">
            {th ? "รวมตลอดกาล" : "all-time"} ฿
            {fmt(stats?.paid_amount_total ?? 0)}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-white/40">
            <UserRound className="h-3 w-3" /> {th ? "คำขอทั้งหมด" : "Requests"}
          </div>
          <div className="mt-1 font-display text-xl font-extrabold">
            {fmt(stats?.requests_total ?? 0)}
          </div>
          <div className="text-[11px] text-white/35">
            {th ? "ถูกปฏิเสธ" : "rejected"} {fmt(stats?.rejected_total ?? 0)}
          </div>
        </Card>
      </div>

      <div className="mt-3 relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/25" />
        <Input
          className="pl-9"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={
            th
              ? "ค้นหา @ผู้ใช้ / รหัสคำขอ / เลขบัญชี / ชื่อ"
              : "Search user, ref, account no or name"
          }
        />
      </div>

      {rows === null ? (
        <div className="mt-4 space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <Card className="mt-4 p-12 text-center text-sm text-white/40">
          {th ? "ไม่มีรายการในหมวดนี้" : "Nothing here."}
        </Card>
      ) : (
        <div className="mt-4 space-y-2">
          {shown.map((row) => (
            <Card key={row.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-lg font-bold text-gold">
                      ฿{fmt(row.receive_thb ?? row.amount_thb)}
                    </span>
                    <Badge
                      className={statusStyle[row.status] ?? "border-white/15"}
                    >
                      {row.status}
                    </Badge>
                    <span className="font-mono text-[11px] text-white/30">
                      {row.ref_code}
                    </span>
                    {Number(row.fee_thb) > 0 && (
                      <Badge className="border-white/10 text-[10px]">
                        {th ? "ค่าธรรมเนียม" : "fee"} ฿{fmt(row.fee_thb)}
                      </Badge>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-white/50">
                    <Avatar
                      src={row.avatar_url}
                      name={row.username}
                      size={20}
                    />
                    <span className="min-w-0 truncate">
                      @{row.username} · {row.bank_name} ·{" "}
                      <span className="font-mono">{row.account_no}</span> ·{" "}
                      {row.account_name}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-white/30">
                    {fmt(row.points_spent)} {th ? "พอยต์ถูกพัก" : "pts held"} ·{" "}
                    {fmtDateTime(row.created_at, th ? "th-TH" : "en-GB")}
                    {row.history && row.history.paid > 0 && (
                      <>
                        {" "}
                        · {th ? "เคยถอนสำเร็จ" : "paid before"}{" "}
                        {row.history.paid} (฿{fmt(row.history.paid_amount)})
                      </>
                    )}
                  </div>
                  {row.reject_reason && (
                    <div className="mt-1 text-[12px] text-red-300/80">
                      {th ? "เหตุผล" : "Reason"}: {row.reject_reason}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="whitespace-nowrap"
                    onClick={() => void openDetail(row)}
                  >
                    <Banknote className="h-3.5 w-3.5" />{" "}
                    {th ? "เปิดคำขอ" : "Open"}
                  </Button>
                  {row.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        variant="danger"
                        className="whitespace-nowrap"
                        onClick={() => {
                          setRejecting(row);
                          setReason("เลขบัญชีไม่ถูกต้อง");
                        }}
                      >
                        <X className="h-3.5 w-3.5" /> {th ? "ปฏิเสธ" : "Reject"}
                      </Button>
                      <Button
                        size="sm"
                        variant="gold"
                        className="whitespace-nowrap"
                        onClick={() => void claim(row)}
                        disabled={!!busy}
                        loading={busy === row.id}
                      >
                        <Check className="h-3.5 w-3.5" />{" "}
                        {th ? "รับรายการก่อนโอน" : "Claim payout"}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* ── detail / payout modal ─────────────────────────────── */}
      <Modal
        open={!!viewing}
        onClose={closeDetail}
        wide
        label={th ? "คำขอถอนเงิน" : "Withdrawal"}
      >
        {viewing && (
          <div className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold">
                {th ? "คำขอถอนเงิน" : "Withdrawal"} · {viewing.ref_code}
              </h3>
              <Badge
                className={statusStyle[viewing.status] ?? "border-white/15"}
              >
                {viewing.status}
              </Badge>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_280px]">
              <div>
                <div className="rounded-xl border border-white/10 bg-black/30 p-3.5">
                  <div className="text-[11px] uppercase tracking-wider text-white/40">
                    {th
                      ? "ตรวจข้อมูล — โอนหลังรับรายการสำเร็จเท่านั้น"
                      : "Verify details — claim successfully before transferring"}
                  </div>
                  <div className="mt-2 space-y-1.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/55">{viewing.bank_name}</span>
                      <button
                        onClick={() =>
                          void copy(viewing.bank_name, th ? "ชื่อธนาคาร" : "bank")
                        }
                        className="text-[11px] text-violet-300 hover:underline"
                      >
                        <Copy className="mr-0.5 inline h-3 w-3" />
                        {th ? "คัดลอก" : "copy"}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-base font-bold">
                        {viewing.account_no}
                      </span>
                      <button
                        onClick={() =>
                          void copy(
                            viewing.account_no,
                            th ? "เลขบัญชี" : "account no",
                          )
                        }
                        className="text-[11px] text-violet-300 hover:underline"
                      >
                        <Copy className="mr-0.5 inline h-3 w-3" />
                        {th ? "คัดลอก" : "copy"}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-white/75">
                        {viewing.account_name}
                      </span>
                      <button
                        onClick={() =>
                          void copy(viewing.account_name, th ? "ชื่อบัญชี" : "name")
                        }
                        className="text-[11px] text-violet-300 hover:underline"
                      >
                        <Copy className="mr-0.5 inline h-3 w-3" />
                        {th ? "คัดลอก" : "copy"}
                      </button>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
                      <span className="text-white/45">
                        {th ? "จำนวนเงินที่ต้องโอน" : "Amount to send"}
                      </span>
                      <span className="font-display text-xl font-black text-gold">
                        ฿{fmt(viewing.receive_thb ?? viewing.amount_thb)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[12px] text-white/35">
                      <span>
                        @{viewing.username} · {fmt(viewing.points_spent)}{" "}
                        {th ? "พอยต์" : "pts"}
                      </span>
                      <span>
                        {fmtDateTime(
                          viewing.created_at,
                          th ? "th-TH" : "en-GB",
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                {viewing.history && (
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-white/40">
                    <Badge className="border-white/10">
                      {th ? "เคยโอนสำเร็จ" : "paid"} {viewing.history.paid} · ฿
                      {fmt(viewing.history.paid_amount)}
                    </Badge>
                    <Badge className="border-white/10">
                      {th ? "เคยถูกปฏิเสธ" : "rejected"}{" "}
                      {viewing.history.rejected}
                    </Badge>
                  </div>
                )}

                <div className="mt-3">
                  <div className="text-[12px] font-semibold text-white/50">
                    {th
                      ? "สลิปโอนเงินของแอดมิน (ลูกค้าเห็นได้)"
                      : "Your transfer slip (visible to the customer)"}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <label className="cursor-pointer">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => void uploadSlip(e.target.files?.[0])}
                        disabled={uploading || !ownsProcessing || !!busy}
                      />
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white/70 transition hover:border-gold/40 hover:text-gold">
                        <FileUp className="h-4 w-4" />{" "}
                        {uploading
                          ? th
                            ? "กำลังอัปโหลด…"
                            : "Uploading…"
                          : pendingSlip
                            ? th
                              ? "เปลี่ยนสลิป"
                              : "Replace slip"
                            : th
                              ? "อัปโหลดสลิป"
                              : "Upload slip"}
                      </span>
                    </label>
                    {pendingSlip && (
                      <span className="text-[11px] text-emerald-300">
                        {th ? "แนบแล้ว" : "attached"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3">
                  <div className="text-[12px] font-semibold text-white/50">
                    {th
                      ? "ข้อความถึงลูกค้า (ไม่บังคับ)"
                      : "Note to the customer (optional)"}
                  </div>
                  <Input
                    className="mt-1.5"
                    value={note}
                    onChange={(e) =>
                      setDraft((d) =>
                        d?.id === viewing.id
                          ? { ...d, note: e.target.value }
                          : d,
                      )
                    }
                    disabled={!ownsProcessing || !!busy}
                    placeholder={
                      th
                        ? "เช่น โอนแล้วนะคะ เลขที่อ้างอิง xxx"
                        : "e.g. Sent via KBank, ref xxx"
                    }
                  />
                </div>
              </div>

              <div>
                <div className="flex min-h-52 items-center justify-center rounded-xl border border-white/10 bg-black/40">
                  {!pendingSlip ? (
                    <span className="px-4 text-center text-xs text-white/35">
                      {th
                        ? "ยังไม่ได้แนบสลิป — ลูกค้าจะเห็นสถานะอย่างเดียว"
                        : "No slip yet — the customer will only see the status"}
                    </span>
                  ) : slipUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={slipUrl}
                      alt="transfer slip"
                      className="max-h-64 w-auto rounded-lg"
                    />
                  ) : (
                    <Skeleton className="h-52 w-40" />
                  )}
                </div>

                {viewing.status === "pending" && (
                  <div className="mt-3 grid gap-2">
                    <Button
                      variant="gold"
                      onClick={() => void claim(viewing)}
                      disabled={!!busy}
                    >
                      {th ? "รับรายการก่อนโอน" : "Claim before transferring"}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => setRejecting(viewing)}
                      disabled={!!busy}
                    >
                      {th ? "ปฏิเสธ + คืนพอยต์" : "Reject + refund"}
                    </Button>
                    <p className="text-xs text-amber-200">
                      {th
                        ? "ห้ามโอนเงินก่อนรับรายการสำเร็จ"
                        : "Do not transfer before claiming successfully."}
                    </p>
                  </div>
                )}
                {viewing.status === "processing" && !ownsProcessing && (
                  <p className="mt-3 text-sm text-amber-200">
                    {th
                      ? "เจ้าหน้าที่คนอื่นรับรายการนี้แล้ว ห้ามโอนซ้ำ"
                      : "Another operator owns this payout. Do not transfer."}
                  </p>
                )}
                {ownsProcessing && (
                  <div className="mt-3 grid gap-2">
                    <p className="text-xs text-amber-200">
                      {th
                        ? "รายการล็อกอยู่กับคุณแล้ว หากเคยโอนหรือหน้าเว็บหลุด ให้ตรวจธนาคารก่อน ห้ามโอนซ้ำ รายการไม่ปลดล็อกอัตโนมัติ"
                        : "Claimed by you. After any interruption, check the bank; do not transfer twice. This claim does not expire automatically."}
                    </p>
                    <label
                      className="text-xs text-white/60"
                      htmlFor="payout-bank-reference"
                    >
                      {th
                        ? "เลขอ้างอิงธุรกรรมธนาคาร (6–128 ตัว)"
                        : "Bank transfer reference (6–128 characters)"}
                    </label>
                    <Input
                      id="payout-bank-reference"
                      value={reference}
                      maxLength={128}
                      disabled={!!busy}
                      onChange={(e) =>
                        setDraft((d) =>
                          d?.id === viewing.id
                            ? { ...d, reference: e.target.value }
                            : d,
                        )
                      }
                    />
                    <Button
                      variant="gold"
                      onClick={() => void pay(viewing)}
                      disabled={
                        !!busy ||
                        uploading ||
                        !pendingSlip ||
                        reference.trim().length < 6
                      }
                      loading={busy === viewing.id}
                    >
                      <Check className="h-4 w-4" />{" "}
                      {th ? "ยืนยันการถอนเงิน (โอนแล้ว)" : "Confirm payout"}
                    </Button>
                    <p className="text-center text-[11px] text-white/35">
                      {th
                        ? "กดยืนยันหลังโอนเงินจริงเท่านั้น ลูกค้าจะได้แจ้งเตือนพร้อมสลิปทันที"
                        : "Only confirm after the money is really sent — the customer is notified with the slip instantly."}
                    </p>
                  </div>
                )}
                {viewing.status === "paid" && (
                  <div className="mt-3 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.07] p-3 text-[12px] text-emerald-200/85">
                    {th ? "โอนแล้วเมื่อ" : "Paid at"}{" "}
                    {viewing.paid_at
                      ? fmtDateTime(viewing.paid_at, th ? "th-TH" : "en-GB")
                      : "—"}
                    {viewing.admin_note && (
                      <div className="mt-1 text-white/50">
                        {viewing.admin_note}
                      </div>
                    )}
                  </div>
                )}
                {viewing.status === "rejected" && (
                  <div className="mt-3 rounded-xl border border-red-400/20 bg-red-500/[0.07] p-3 text-[12px] text-red-200/85">
                    {viewing.reject_reason} · {fmt(viewing.points_spent)}{" "}
                    {th ? "พอยต์คืนแล้ว" : "pts refunded"}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!rejecting} onClose={() => setRejecting(null)}>
        <div className="p-6">
          <h3 className="font-display text-lg font-bold">
            {th ? "ปฏิเสธคำขอถอนเงิน" : "Reject withdrawal"}
          </h3>
          <p className="mt-1 text-xs text-white/45">
            {rejecting
              ? `${th ? "พอยต์จะถูกคืน" : "Points refunded"} ${fmt(rejecting.points_spent)} → @${rejecting.username}`
              : ""}
          </p>
          <Input
            className="mt-3"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              th ? "เหตุผลที่แสดงให้ลูกค้าเห็น" : "Reason shown to the customer"
            }
          />
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRejecting(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="danger"
              onClick={reject}
              loading={busy === rejecting?.id}
            >
              {th ? "ยืนยันปฏิเสธ" : "Confirm reject"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
