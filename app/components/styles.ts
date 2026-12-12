import type { CSSProperties } from "react";

export const card: CSSProperties = { border: "1px solid #ccc", borderRadius: 6, padding: 16, marginBottom: 16 };
export const table: CSSProperties = { borderCollapse: "collapse", width: "100%" };
export const th: CSSProperties = { textAlign: "left", borderBottom: "1px solid #999", padding: "4px 8px" };
export const td: CSSProperties = { borderBottom: "1px solid #eee", padding: "4px 8px" };
export const num: CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
export const errorText: CSSProperties = { color: "#b00020" };
export const okText: CSSProperties = { color: "#1b6e20" };
export const badge = (bg: string): CSSProperties => ({
  background: bg,
  color: "#fff",
  borderRadius: 4,
  padding: "1px 6px",
  fontSize: 12,
  marginLeft: 6,
});
export const button: CSSProperties = { marginRight: 8, padding: "4px 10px" };
