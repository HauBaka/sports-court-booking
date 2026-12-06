const STEPS = ["Xác nhận", "Đặt cọc", "Xong"];

/** Thanh 3 bước của luồng đặt sân. `at` là bước hiện tại (đếm từ 0). */
export default function BookingSteps({ at }) {
  return (
    <ol className="steps" aria-label="Các bước">
      {STEPS.map((s, i) => (
        <li key={s} className={i <= at ? "on" : ""} aria-current={i === at ? "step" : undefined}>{s}</li>
      ))}
    </ol>
  );
}
