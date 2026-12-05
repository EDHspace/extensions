import type { ComponentProps } from "react";
import { Field } from "./field";

export function SearchInput({
    onValueChange, ...props
}: Omit<ComponentProps<typeof Field>, "type" | "value" | "onChange" | "defaultValue"> & {
    value: string;
    onValueChange: (value: string) => void;
}) {
    return <Field {...props} type="search" onChange={(event) => onValueChange(event.currentTarget.value)} />;
}
