import { useId, useRef, type ReactNode } from "react";
import { Button } from "./button";

export function Tabs({ label, items, value, onValueChange }: {
    label: string;
    items: readonly { id: string; label: string; content: ReactNode }[];
    value: string;
    onValueChange: (id: string) => void;
}) {
    const prefix = useId();
    const buttons = useRef<(HTMLButtonElement | null)[]>([]);
    return <>
        <div className="edhspace-tabs" role="tablist" aria-label={label}>
            {items.map((item, index) => <Button key={item.id} role="tab"
                id={`${prefix}-tab-${index}`} aria-controls={`${prefix}-panel-${index}`}
                aria-selected={value === item.id} tabIndex={value === item.id ? 0 : -1}
                ref={(element) => { buttons.current[index] = element; }}
                onClick={() => onValueChange(item.id)}
                onKeyDown={(event) => {
                    let next: number;
                    switch (event.key) {
                        case "ArrowRight": next = (index + 1) % items.length; break;
                        case "ArrowLeft": next = (index + items.length - 1) % items.length; break;
                        case "Home": next = 0; break;
                        case "End": next = items.length - 1; break;
                        default: return;
                    }
                    event.preventDefault();
                    buttons.current[next]?.focus();
                    onValueChange(items[next].id);
                }}>{item.label}</Button>)}
        </div>
        {items.map((item, index) => <div key={item.id} role="tabpanel" tabIndex={0}
            id={`${prefix}-panel-${index}`} aria-labelledby={`${prefix}-tab-${index}`}
            hidden={value !== item.id}>{item.content}</div>)}
    </>;
}
