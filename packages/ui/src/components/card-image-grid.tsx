import { Children, type ReactNode } from "react";

export function CardImageGrid({ label, children }: { label: string; children: ReactNode }) {
    return <ul className="edhspace-image-grid" aria-label={label}>
        {Children.map(children, (child) => child != null && <li>{child}</li>)}
    </ul>;
}
