"use client";

import { Field } from "@/components/ui/field";
import { Toggle } from "@/components/ui/toggle";
import { POLICY_RANGES, policyErrors, type AdminQuestionRow, type PolicyForm, type PolicyNumberField } from "@/lib/admin/lesson-questions";

const FIELDS: { key: PolicyNumberField; label: string; helper?: string }[] = [
  { key: "pass_percent", label: "Điểm đạt (%)" },
  { key: "time_limit_minutes", label: "Thời gian (phút)", helper: "Hết giờ thì máy chủ tự nộp." },
  { key: "max_attempts", label: "Số lượt tối đa" },
  { key: "cooldown_minutes", label: "Chờ giữa lượt (phút)", helper: "Sau lượt chưa đạt." },
];

/**
 * Figma 148:5679 "Cài đặt bài test": the five fields of the `tests` row (ranges from the backend).
 * Questions per attempt and shuffling wait for the backend (issue #162): shown off, never sent.
 */
export function TestPolicyCard({ form, onChange, touched }: { form: PolicyForm; onChange: (f: PolicyForm) => void; touched: boolean }) {
  const errors = policyErrors(form);
  return (
    <section aria-labelledby="test-policy-title" className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-raised p-5">
      <h2 id="test-policy-title" className="type-body-m font-semibold text-fg">
        Cài đặt bài test
      </h2>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        {FIELDS.map((f) => (
          <Field
            key={f.key}
            label={f.label}
            type="number"
            inputMode="numeric"
            min={POLICY_RANGES[f.key][0]}
            max={POLICY_RANGES[f.key][1]}
            value={form[f.key]}
            onChange={(e) => onChange({ ...form, [f.key]: e.target.value })}
            error={touched || errors[f.key] ? errors[f.key] : undefined}
            helper={f.helper}
          />
        ))}
      </div>
      <Toggle checked={form.is_final} onChange={(is_final) => onChange({ ...form, is_final })} label="Test cuối khoá (xét chứng chỉ)" />
      <p className="type-body-s text-dim">Khoá có chứng chỉ cần đúng một bài test cuối khoá đang hiện.</p>
      <div className="flex flex-col gap-3 border-t border-line-subtle pt-4">
        <p className="type-micro text-dim">Chờ Backend</p>
        <Toggle checked={false} onChange={() => undefined} disabled label="Số câu mỗi lượt: tất cả câu" />
        <Toggle checked={false} onChange={() => undefined} disabled label="Xáo thứ tự câu" />
        <Toggle checked={false} onChange={() => undefined} disabled label="Xáo thứ tự phương án" />
      </div>
    </section>
  );
}

/** Figma "Tóm tắt" under the policy. */
export function TestSummary({ form, rows }: { form: PolicyForm; rows: AdminQuestionRow[] }) {
  const count = (k: AdminQuestionRow["kind"]) => rows.filter((r) => r.kind === k).length;
  const graded = rows.filter((r) => r.kind !== "code").length;
  const pass = Number(form.pass_percent);
  const need = Number.isFinite(pass) ? Math.ceil((pass / 100) * graded) : 0;
  const lines: [string, string][] = [
    ["Câu", `${rows.length}`],
    ["Loại", `${count("choice")} một đáp án · ${count("text")} điền · ${count("code")} code`],
    ["Đạt khi", `≥ ${form.pass_percent}%${graded ? ` (${need}/${graded} câu)` : ""}`],
    ["Lượt", `${form.max_attempts} lượt · chờ ${form.cooldown_minutes} phút`],
  ];
  return (
    <section aria-labelledby="test-summary-title" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-5">
      <h2 id="test-summary-title" className="type-body-m font-semibold text-fg">
        Tóm tắt
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        {lines.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="type-micro text-dim">{k}</dt>
            <dd className="type-body-s text-right text-fg">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
