// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export default function Page() {
  return <p className="p-4">/members: trang giữ chỗ (đã đăng nhập).</p>;
}
