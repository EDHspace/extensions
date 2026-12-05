import type { ReactNode } from "react";

export function LabelChip({ children }: { children: ReactNode }) {
    return <span className="edhspace-label-chip">{children}</span>;
}
