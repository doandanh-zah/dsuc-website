"use client";

import { Field } from "@/components/ui/field";
import { Toggle } from "@/components/ui/toggle";
import { drawProblem, MAX_QUESTIONS_PER_ATTEMPT, POLICY_RANGES, policyErrors, type AdminQuestionRow, type PolicyForm, type PolicyNumberField } from "@/lib/admin/lesson-questions";

const FIELDS: { key: PolicyNumberField; label: string; helper?: string }[] = [
  { key: "pass_percent", label: "Điểm đạt (%)" },
  { key: "time_limit_minutes", label: "Thời gian (phút)", helper: "Hết giờ thì máy chủ tự nộp." },
  { key: "max_attempts", label: "Số lượt tối đa" },
  { key: "cooldown_minutes", label: "Chờ giữa lượt (phút)", helper: "Sau lượt chưa đạt." },
];

/**
 * Figma 148:5679 "Cài đặt bài test": the writable fields of the `tests` row (ranges from the backend).
 * Option shuffling is per question (`shuffle_options` on each choice question), not here.
 */
export function TestPolicyCard({
  form,
  onChange,
  touched,
  questionCount,
}: {
  form: PolicyForm;
  onChange: (f: PolicyForm) => void;
  touched: boolean;
  questionCount: number;
}) {
  const errors = policyErrors(form);
  const draw = drawProblem(form, questionCount);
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
      <div className="flex flex-col gap-4 border-t border-line-subtle pt-4">
        <Field
          label="Số câu mỗi lượt"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_QUESTIONS_PER_ATTEMPT}
          placeholder={`Tất cả (${questionCount})`}
          value={form.questions_per_attempt}
          onChange={(e) => onChange({ ...form, questions_per_attempt: e.target.value })}
          error={errors.questions_per_attempt ?? draw ?? undefined}
          helper="Để trống: mọi câu. Có số: mỗi lượt mới bốc ngẫu nhiên từng ấy câu."
        />
        <Toggle checked={form.shuffle_questions} onChange={(shuffle_questions) => onChange({ ...form, shuffle_questions })} label="Xáo thứ tự câu" />
        <p className="type-body-s text-dim">Xáo phương án bật ở từng câu Một đáp án. Học viên nhận thứ tự mới ở mỗi lượt mới.</p>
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
    ["Câu", form.questions_per_attempt.trim() ? `${form.questions_per_attempt.trim()}/${rows.length} mỗi lượt` : `${rows.length}`],
    ["Loại", `${count("choice")} một đáp án · ${count("text")} điền · ${count("code")} code`],
    ["Đạt khi", `≥ ${form.pass_percent}%${graded ? ` (${need}/${graded} câu)` : ""}`],
    ["Lượt", `${form.max_attempts} lượt · chờ ${form.cooldown_minutes} phút`],
    ["Thứ tự", form.shuffle_questions ? "Xáo câu mỗi lượt" : "Giữ nguyên"],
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
