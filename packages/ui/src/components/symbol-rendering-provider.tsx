import type { ReactNode } from "react";
import { SymbolRenderingContext } from "../contexts/symbol-rendering";

export function SymbolRenderingProvider({
    mode,
    children,
}: {
    mode: "images" | "text";
    children: ReactNode;
}) {
    return (
        <SymbolRenderingContext.Provider value={mode}>
            {children}
        </SymbolRenderingContext.Provider>
    );
}
