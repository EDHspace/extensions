import { Symbol } from "./symbol";

const colors = { W: "White", U: "Blue", B: "Black", R: "Red", G: "Green" } as const;
export type IdentityColor = keyof typeof colors;
const order = Object.keys(colors) as IdentityColor[];

export function ColorIdentityPicker({ label = "Color identity", value, onValueChange }: {
    label?: string;
    value: readonly IdentityColor[];
    onValueChange: (colors: IdentityColor[]) => void;
}) {
    return <fieldset className="edhspace-identity">
        <legend>{label}</legend>
        {order.map((color) => (
            <label key={color}>
                <input type="checkbox" checked={value.includes(color)} onChange={(event) => {
                    onValueChange(order.filter((c) => c === color ? event.currentTarget.checked : value.includes(c)));
                }} />
                <span aria-hidden="true"><Symbol token={`{${color}}`} /></span>
                {colors[color]}
            </label>
        ))}
    </fieldset>;
}
