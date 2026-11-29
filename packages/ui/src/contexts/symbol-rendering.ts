import { createContext } from "react";

export const SymbolRenderingContext = createContext<"images" | "text">("images");
